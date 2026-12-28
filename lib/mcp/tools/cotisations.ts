import { z } from "zod";
import { businessPath } from "@/lib/business-path";
import type { ChargesSummary } from "@/lib/finance/charges";
import { CPS_DCA_URL, type DeclarationSummary } from "@/lib/finance/declarations";
import type { getObligationSummary } from "@/lib/finance/obligations";
import type { PlafondSummary } from "@/lib/finance/plafonds";
import type { PeriodSummary } from "@/lib/finance/types";
import {
  getCotisations,
  getObligations,
  markDeclared,
  saveObligation,
  saveReserve,
  undoDeclaration,
} from "@/lib/services/cotisations";
import {
  declarationSchema,
  obligationSchema,
  obligationTypeSchema,
  reserveSchema,
} from "@/lib/services/schemas";
import type { CotisationReserve } from "@/lib/types/database";
import { businessId, isoDay, round2, type ToolContext } from "../tool";

export const presentPeriod = (period: PeriodSummary) => ({
  period_key: period.periodKey,
  label: period.label,
  start: isoDay(period.startDate),
  end: isoDay(period.endDate),
  turnover: round2(period.turnover),
  declared_turnover: period.declaredTurnover,
  cotisations_due: round2(period.cotisationsDue),
  paid_invoice_count: period.invoiceCount,
});

export const presentPlafond = (plafond: PlafondSummary) => ({
  year: plafond.year,
  ceiling: plafond.ceiling,
  turnover: round2(plafond.ytdTurnover),
  percent_used: round2(plafond.percentUsed),
  remaining: round2(plafond.remaining),
  status: plafond.status,
  projected_annual: plafond.projectedAnnual,
});

export const presentCharges = (charges: ChargesSummary) => ({
  total: round2(charges.total),
  lines: charges.lines.map(({ label, amount }) => ({ label, amount: round2(amount) })),
});

export const presentDeclaration = (declaration: DeclarationSummary) => ({
  period_key: declaration.periodKey,
  status: declaration.status,
  deadline: isoDay(declaration.deadline),
  days_until_deadline: declaration.daysUntilDeadline,
  turnover_to_declare: Math.round(declaration.turnoverEstimate),
  declared_on: declaration.declaredAt,
  declared_turnover: declaration.declaredTurnover,
  declare_url: CPS_DCA_URL,
});

export const presentObligations = ({
  year,
  obligations,
}: Awaited<ReturnType<typeof getObligationSummary>>) => ({
  year,
  obligations: obligations.map((obligation) => ({
    type: obligation.type,
    label: obligation.label,
    name: obligation.fullName,
    description: obligation.description,
    amount_due: obligation.amountDue,
    amount_paid: obligation.amountPaid,
    due_date: isoDay(obligation.dueDate),
    status: obligation.status,
    paid_at: obligation.paidAt,
    notes: obligation.notes,
    payment_url: obligation.paymentUrl,
  })),
});

const presentReserve = (reserve: CotisationReserve | null) => ({
  amount_set_aside: Number(reserve?.amount_set_aside ?? 0),
  amount_paid: Number(reserve?.amount_paid ?? 0),
  notes: reserve?.notes ?? null,
});

const periodKey = z
  .string()
  .regex(/^\d{4}-(Q[1-4]|\d{2})$/, "Période invalide (ex. 2026-Q3 ou 2026-09)")
  .describe("Période de déclaration : trimestre (2026-Q3) ou mois (2026-09), selon la fréquence");

export function registerCotisationTools({ ctx, origin, define }: ToolContext) {
  const show = async (business: string, key?: string) => {
    const { summary, selected, reserve, reserves, declaration, plafond, charges } =
      await getCotisations(ctx, business, key);
    return {
      period: presentPeriod(selected),
      cps_breakdown: selected.cpsBreakdown,
      payments: summary.periodInvoices.map((payment) => ({
        invoice_id: payment.invoice_id,
        reference: payment.reference,
        paid_on: payment.paid_at,
        amount_ht_eur: round2(payment.total_ht_base),
        to_set_aside: round2(payment.reserveAmount),
      })),
      declaration: presentDeclaration(declaration),
      reserve: presentReserve(reserve),
      charges: presentCharges(charges),
      ceiling: presentPlafond(plafond),
      year_to_date: {
        turnover: round2(summary.ytdTurnover),
        cotisations: round2(summary.ytdCotisations),
      },
      history: summary.periodHistory.map((period) => {
        const saved = reserves.find((r) => r.period_key === period.periodKey);
        return {
          ...presentPeriod(period),
          declared_on: saved?.declared_at ?? null,
          amount_paid: Number(saved?.amount_paid ?? 0),
        };
      }),
      url: `${origin}${businessPath(business, `/cotisations?period=${selected.periodKey}`)}`,
    };
  };

  define({
    name: "get_cotisations",
    title: "Voir les cotisations CPS",
    description:
      "Micro-entreprise : cotisations CPS d'une période (par défaut, celle en cours), encaissements pris en compte, détail du calcul, déclaration et échéance, provisions, plafond annuel et historique de toutes les périodes. Montants en euros.",
    effect: "read",
    input: z.object({ business_id: businessId, period_key: periodKey.optional() }),
    run: ({ business_id, period_key }) => show(business_id, period_key),
  });

  define({
    name: "mark_declared",
    title: "Marquer une période comme déclarée",
    description:
      "Enregistre que l'utilisateur a déclaré son chiffre d'affaires à la CPS pour une période. N'envoie rien à la CPS : la déclaration se fait sur son site (declare_url de get_cotisations).",
    effect: "add",
    input: declarationSchema.extend({ business_id: businessId, period_key: periodKey }),
    run: async ({ business_id, period_key, ...input }) => {
      await markDeclared(ctx, business_id, period_key, input);
      const { period, declaration } = await show(business_id, period_key);
      return { period, declaration };
    },
  });

  define({
    name: "undo_declaration",
    title: "Annuler le marquage « déclarée »",
    description:
      "Remet une période à déclarer et efface le chiffre d'affaires déclaré enregistré. Ne change rien auprès de la CPS.",
    effect: "change",
    input: z.object({ business_id: businessId, period_key: periodKey }),
    run: async ({ business_id, period_key }) => {
      await undoDeclaration(ctx, business_id, period_key);
      const { period, declaration } = await show(business_id, period_key);
      return { period, declaration };
    },
  });

  define({
    name: "update_cotisation_reserve",
    title: "Modifier les provisions d'une période",
    description:
      "Enregistre le montant mis de côté, le montant versé à la CPS ou une note pour une période. Les montants sont des totaux qui remplacent les valeurs actuelles. Ne déclenche aucun paiement.",
    effect: "change",
    input: reserveSchema.extend({ business_id: businessId, period_key: periodKey }),
    run: async ({ business_id, period_key, ...input }) => ({
      period_key,
      reserve: presentReserve(await saveReserve(ctx, business_id, period_key, input)),
    }),
  });

  define({
    name: "get_obligations",
    title: "Voir les obligations annuelles",
    description:
      "CFAE et TED de l'année : montant dû, montant payé, échéance et lien de paiement.",
    effect: "read",
    input: z.object({ business_id: businessId }),
    run: async ({ business_id }) => presentObligations(await getObligations(ctx, business_id)),
  });

  define({
    name: "update_obligation",
    title: "Modifier une obligation annuelle",
    description:
      "Enregistre le montant dû, le montant payé, la date de paiement ou une note pour la CFAE ou la TED de l'année. Ne déclenche aucun paiement.",
    effect: "change",
    input: obligationSchema.extend({ business_id: businessId, type: obligationTypeSchema }),
    run: async ({ business_id, type, ...input }) => {
      await saveObligation(ctx, business_id, type, input);
      return presentObligations(await getObligations(ctx, business_id));
    },
  });
}
