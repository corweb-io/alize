import type { z } from "zod";
import {
  LEGAL_FORMS,
  getLegalForm,
  getLegalFormDefinition,
  isOnboardingComplete,
} from "@/lib/finance/legal-forms";
import type { Business, BusinessRole, FiscalSettings } from "@/lib/types/database";
import { requireAdmin, type ServiceContext } from "./context";
import { ServiceError, fromDbError } from "./errors";
import type { UpdateBusinessInput, createBusinessSchema } from "./schemas";

/** Businesses the user belongs to, with their role in each. */
export async function listBusinesses({
  supabase,
  userId,
}: ServiceContext): Promise<(Business & { role: BusinessRole })[]> {
  const { data, error } = await supabase
    .from("businesses")
    .select("*, business_members!inner(role, user_id)")
    .eq("business_members.user_id", userId)
    .order("created_at", { ascending: true });
  if (error) throw fromDbError(error);
  return data.map(({ business_members, ...business }) => ({
    ...(business as Business),
    role: business_members[0].role as BusinessRole,
  }));
}

export async function findBusiness(
  { supabase }: ServiceContext,
  businessId: string
): Promise<Business> {
  const { data, error } = await supabase
    .from("businesses")
    .select("*")
    .eq("id", businessId)
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw new ServiceError("Entreprise introuvable", 404);
  return data as Business;
}

/** Drops the settings that make no sense for the chosen structure. */
export function normalizeFiscalSettings(settings: FiscalSettings): FiscalSettings {
  const form = getLegalFormDefinition(settings);
  const activityType = form.hasActivityType ? settings.activity_type : undefined;
  return {
    ...settings,
    activity_type: activityType,
    is_majority_manager:
      settings.legal_form === "sarl" ? (settings.is_majority_manager ?? true) : undefined,
    versement_liberatoire: form.isMicro ? (settings.versement_liberatoire ?? false) : false,
    is_artisan: activityType === "prestations_bic" ? (settings.is_artisan ?? false) : false,
  };
}

/** Keeps the current value of omitted keys; null clears a key. */
function mergeText<T extends object>(current: T | undefined, changes: object): T {
  return {
    ...current,
    ...Object.fromEntries(
      Object.entries(changes)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, value ?? ""])
    ),
  } as T;
}

/** Updates only the given fields of the given sections. */
export async function updateBusiness(
  ctx: ServiceContext,
  businessId: string,
  sections: UpdateBusinessInput
): Promise<Business> {
  const { company, banking, legal, fiscal } = Object.fromEntries(
    Object.entries(sections).filter(([, fields]) =>
      Object.values(fields ?? {}).some((value) => value !== undefined)
    )
  ) as UpdateBusinessInput;
  await requireAdmin(ctx, businessId);
  const current = await findBusiness(ctx, businessId);
  const changes: Record<string, unknown> = {};

  if (company) {
    for (const [key, value] of Object.entries(company)) {
      if (value !== undefined) changes[key] = value || null;
    }
  }
  if (banking) changes.banking_info = mergeText(current.banking_info, banking);
  if (fiscal) {
    changes.fiscal_settings = normalizeFiscalSettings({
      ...current.fiscal_settings,
      legal_form: getLegalForm(current.fiscal_settings),
      ...Object.fromEntries(Object.entries(fiscal).filter(([, value]) => value !== undefined)),
    });
  }
  if (legal) {
    const { share_capital: capital, ...text } = legal;
    const merged = mergeText(current.legal_info, text);
    const { requiresShareCapital, label } = getLegalFormDefinition(
      (changes.fiscal_settings as FiscalSettings | undefined) ?? current.fiscal_settings
    );
    if (capital && !requiresShareCapital) {
      throw new ServiceError(`Une ${label} n'a pas de capital social`);
    }
    changes.legal_info = {
      ...merged,
      share_capital: requiresShareCapital
        ? ((capital === undefined ? merged.share_capital : capital) ?? undefined)
        : undefined,
    };
  }

  if (!Object.keys(changes).length) throw new ServiceError("Aucune modification demandée");

  const { data, error } = await ctx.supabase
    .from("businesses")
    .update(changes)
    .eq("id", businessId)
    .select("*")
    .maybeSingle();
  if (error) throw fromDbError(error, "Mise à jour impossible");
  if (!data) throw new ServiceError("Entreprise introuvable", 404);
  return data as Business;
}

export async function createBusiness(
  ctx: ServiceContext,
  { company_name, fiscal }: z.infer<typeof createBusinessSchema>
): Promise<{ id: string }> {
  const settings = normalizeFiscalSettings({
    declaration_frequency: "quarterly",
    employee_count: 0,
    ...fiscal,
  });
  if (!isOnboardingComplete(settings)) {
    throw new ServiceError(
      `Précisez le type d'activité : il est obligatoire pour la forme ${LEGAL_FORMS[fiscal.legal_form].label}`
    );
  }

  const { data, error } = await ctx.supabase.rpc("create_business", {
    p_company_name: company_name,
    p_fiscal_settings: settings,
    p_email: ctx.email ?? null,
  });
  if (error) throw fromDbError(error, "Enregistrement impossible");
  return { id: data as string };
}
