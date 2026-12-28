import type { z } from "zod";
import { computePeriodCharges } from "@/lib/finance/charges";
import { isMicroFiscalSettingsComplete } from "@/lib/finance/cotisations-st-barth";
import { buildDeclarationSummary } from "@/lib/finance/declarations";
import { getLegalFormDefinition, isMicroEntreprise } from "@/lib/finance/legal-forms";
import { getObligationSummary } from "@/lib/finance/obligations";
import type { ObligationType } from "@/lib/finance/obligations-st-barth";
import { getPlafondSummary } from "@/lib/finance/plafonds";
import { getCotisationSummary } from "@/lib/finance/turnover";
import type { AnnualObligation, CotisationReserve } from "@/lib/types/database";
import { todayInStBarth } from "@/lib/utils/dates";
import { findBusiness } from "./businesses";
import { requireEditor, type ServiceContext } from "./context";
import { ServiceError, fromDbError } from "./errors";
import type { declarationSchema, obligationSchema, reserveSchema } from "./schemas";

/** CPS contributions of a micro-entreprise, as shown on the Cotisations page. */
export async function getCotisations(
  ctx: ServiceContext,
  businessId: string,
  periodKey?: string
) {
  const { fiscal_settings: settings } = await findBusiness(ctx, businessId);
  if (!isMicroEntreprise(settings)) {
    throw new ServiceError(
      `Le calcul automatique des cotisations CPS est réservé aux micro-entreprises. Pour une ${getLegalFormDefinition(settings).label}, les cotisations dépendent du bénéfice ou de la rémunération.`,
      409
    );
  }
  if (!isMicroFiscalSettingsComplete(settings)) {
    throw new ServiceError(
      "Configurez d'abord la date de début d'activité, le type d'activité et la fréquence de déclaration dans les paramètres fiscaux",
      409
    );
  }

  const [summary, { data, error }] = await Promise.all([
    getCotisationSummary(ctx.supabase, businessId, settings, { periodKey }),
    ctx.supabase.from("cotisation_reserves").select("*").eq("business_id", businessId),
  ]);
  if (error) throw fromDbError(error);

  const selected = summary.selectedPeriodSummary;
  if (periodKey && selected.periodKey !== periodKey) {
    throw new ServiceError(
      `Période inconnue : ${periodKey}. Périodes disponibles : ${summary.periodHistory
        .map((period) => period.periodKey)
        .join(", ")}`,
      404
    );
  }

  const reserves = data as CotisationReserve[];
  const reserve = reserves.find((r) => r.period_key === selected.periodKey) ?? null;
  return {
    settings,
    summary,
    selected,
    reserves,
    reserve,
    declaration: buildDeclarationSummary(settings, selected, reserve?.declared_at),
    plafond: getPlafondSummary(settings.activity_type, summary.ytdTurnover),
    charges: computePeriodCharges(
      settings,
      selected.turnover,
      selected.label,
      selected.startDate.getFullYear(),
      selected.startDate
    ),
  };
}

/** Changes only the given columns of the period's row, creating it if needed. */
async function saveReserveColumns(
  { supabase }: ServiceContext,
  businessId: string,
  periodKey: string,
  columns: Partial<CotisationReserve>
): Promise<CotisationReserve> {
  const { data, error } = await supabase
    .from("cotisation_reserves")
    .upsert(
      {
        ...columns,
        business_id: businessId,
        period_key: periodKey,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "business_id,period_key" }
    )
    .select("*")
    .single();
  if (error) throw fromDbError(error, "Enregistrement impossible");
  return data as CotisationReserve;
}

export async function saveReserve(
  ctx: ServiceContext,
  businessId: string,
  periodKey: string,
  input: z.infer<typeof reserveSchema>
) {
  await requireEditor(ctx, businessId);
  await getCotisations(ctx, businessId, periodKey); // Checks the period exists.
  const columns: Record<string, unknown> = {};
  if (input.amount_set_aside !== undefined) columns.amount_set_aside = input.amount_set_aside;
  if (input.amount_paid !== undefined) columns.amount_paid = input.amount_paid;
  if (input.notes !== undefined) columns.notes = input.notes || null;
  if (!Object.keys(columns).length) throw new ServiceError("Aucune modification demandée");
  return saveReserveColumns(ctx, businessId, periodKey, columns);
}

export async function markDeclared(
  ctx: ServiceContext,
  businessId: string,
  periodKey: string,
  input: z.infer<typeof declarationSchema>
) {
  await requireEditor(ctx, businessId);
  const { reserve, selected } = await getCotisations(ctx, businessId, periodKey);
  if (reserve?.declared_at) {
    throw new ServiceError(
      "Cette période est déjà déclarée. Annulez la déclaration pour la corriger",
      409
    );
  }
  return saveReserveColumns(ctx, businessId, periodKey, {
    declared_at: todayInStBarth(),
    declared_turnover: input.declared_turnover ?? Math.round(selected.turnover),
  });
}

export async function undoDeclaration(
  ctx: ServiceContext,
  businessId: string,
  periodKey: string
) {
  await requireEditor(ctx, businessId);
  const { reserve } = await getCotisations(ctx, businessId, periodKey);
  if (!reserve?.declared_at) {
    throw new ServiceError("Cette période n'est pas marquée comme déclarée", 409);
  }
  return saveReserveColumns(ctx, businessId, periodKey, {
    declared_at: null,
    declared_turnover: null,
  });
}

/** This year's CFAE and TED. */
export async function getObligations(ctx: ServiceContext, businessId: string) {
  const { fiscal_settings } = await findBusiness(ctx, businessId);
  return getObligationSummary(ctx.supabase, businessId, fiscal_settings ?? {});
}

export async function saveObligation(
  ctx: ServiceContext,
  businessId: string,
  type: ObligationType,
  input: z.infer<typeof obligationSchema>
): Promise<AnnualObligation> {
  await requireEditor(ctx, businessId);
  const { obligations, year } = await getObligations(ctx, businessId);
  const current = obligations.find((obligation) => obligation.type === type);
  if (!current) {
    throw new ServiceError(`Cette obligation n'est pas due pour ${year}`, 409);
  }
  if (!Object.values(input).some((value) => value !== undefined)) {
    throw new ServiceError("Aucune modification demandée");
  }

  const { data, error } = await ctx.supabase
    .from("annual_obligations")
    .upsert(
      {
        business_id: businessId,
        year,
        obligation_type: type,
        // Falls back to the computed amount when nothing was saved yet.
        amount_due: input.amount_due ?? current.amountDue,
        ...(input.amount_paid !== undefined && { amount_paid: input.amount_paid }),
        ...(input.paid_at !== undefined && { paid_at: input.paid_at || null }),
        ...(input.notes !== undefined && { notes: input.notes || null }),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "business_id,year,obligation_type" }
    )
    .select("*")
    .single();
  if (error) throw fromDbError(error, "Enregistrement impossible");
  return data as AnnualObligation;
}
