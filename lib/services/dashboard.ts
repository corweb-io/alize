import { isUuid } from "@/lib/business-path";
import { computePeriodCharges } from "@/lib/finance/charges";
import { isMicroFiscalSettingsComplete } from "@/lib/finance/cotisations-st-barth";
import { buildDeclarationSummary } from "@/lib/finance/declarations";
import { getObligationSummary } from "@/lib/finance/obligations";
import { getPlafondSummary } from "@/lib/finance/plafonds";
import { getReceivablesSummary, getRevenueSummary } from "@/lib/finance/revenue";
import { getCotisationSummary } from "@/lib/finance/turnover";
import type { FiscalSettings } from "@/lib/types/database";
import { findBusiness } from "./businesses";
import type { ServiceContext } from "./context";
import { ServiceError, fromDbError } from "./errors";

/** Current-period figures that only exist for a micro-entreprise. */
async function getMicroOverview(
  { supabase }: ServiceContext,
  businessId: string,
  settings: FiscalSettings
) {
  if (!isMicroFiscalSettingsComplete(settings)) return null;

  const cotisations = await getCotisationSummary(supabase, businessId, settings);
  const period = cotisations.periodSummary;
  const { data: reserve, error } = await supabase
    .from("cotisation_reserves")
    .select("declared_at")
    .eq("business_id", businessId)
    .eq("period_key", period.periodKey)
    .maybeSingle();
  if (error) throw fromDbError(error);

  return {
    cotisations,
    plafond: getPlafondSummary(settings.activity_type, cotisations.ytdTurnover),
    charges: computePeriodCharges(
      settings,
      period.turnover,
      period.label,
      period.startDate.getFullYear(),
      period.startDate
    ),
    declaration: buildDeclarationSummary(settings, period, reserve?.declared_at),
  };
}

/** Everything the dashboard shows for a business. */
export async function getDashboard(ctx: ServiceContext, businessId: string) {
  const { supabase } = ctx;
  if (!isUuid(businessId)) throw new ServiceError("Entreprise introuvable", 404);
  const business = await findBusiness(ctx, businessId);
  const settings = (business.fiscal_settings || {}) as FiscalSettings;

  const [clients, recent, revenue, receivables, obligations, micro] = await Promise.all([
    supabase
      .from("clients")
      .select("*", { count: "exact", head: true })
      .eq("business_id", businessId),
    supabase
      .from("invoices")
      .select("id, reference, document_type, invoice_date, status, client_id, clients(name)")
      .eq("business_id", businessId)
      .order("created_at", { ascending: false })
      .limit(5),
    getRevenueSummary(supabase, businessId),
    getReceivablesSummary(supabase, businessId),
    getObligationSummary(supabase, businessId, settings),
    getMicroOverview(ctx, businessId, settings),
  ]);
  if (clients.error) throw fromDbError(clients.error);
  if (recent.error) throw fromDbError(recent.error);

  return {
    business,
    clientCount: clients.count ?? 0,
    recentInvoices: recent.data,
    revenue,
    receivables,
    obligations,
    micro,
  };
}
