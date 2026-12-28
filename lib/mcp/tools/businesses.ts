import { z } from "zod";
import { businessPath } from "@/lib/business-path";
import {
  getLegalForm,
  getLegalFormDefinition,
  isOnboardingComplete,
} from "@/lib/finance/legal-forms";
import {
  createBusiness,
  listBusinesses,
  updateBusiness,
} from "@/lib/services/businesses";
import { getDashboard } from "@/lib/services/dashboard";
import { ServiceError } from "@/lib/services/errors";
import {
  bankingSchema,
  companySchema,
  createBusinessSchema,
  fiscalSchema,
  legalSchema,
  type UpdateBusinessInput,
} from "@/lib/services/schemas";
import type { Business } from "@/lib/types/database";
import { businessId, round2, type ToolContext } from "../tool";
import {
  presentCharges,
  presentDeclaration,
  presentObligations,
  presentPeriod,
  presentPlafond,
} from "./cotisations";

function presentBusiness(business: Business) {
  return {
    id: business.id,
    company_name: business.company_name,
    address: business.address,
    phone: business.phone,
    email: business.email,
    default_currency: business.default_currency,
    banking: business.banking_info ?? {},
    legal: business.legal_info ?? {},
    fiscal: business.fiscal_settings ?? {},
    legal_form_label: getLegalFormDefinition(business.fiscal_settings).label,
    setup_complete: isOnboardingComplete(business.fiscal_settings),
  };
}

export function registerBusinessTools({ ctx, origin, define }: ToolContext) {
  define({
    name: "list_businesses",
    title: "Lister les entreprises",
    description:
      "Entreprises de l'utilisateur, avec leur identifiant et son rôle dans chacune (owner, admin, member, ou accountant : lecture seule). À appeler en premier.",
    effect: "read",
    input: z.object({}),
    run: async () => {
      const businesses = await listBusinesses(ctx);
      return {
        businesses: businesses.map((business) => ({
          id: business.id,
          company_name: business.company_name,
          role: business.role,
          legal_form: getLegalForm(business.fiscal_settings),
          default_currency: business.default_currency,
          setup_complete: isOnboardingComplete(business.fiscal_settings),
          url: `${origin}${businessPath(business.id)}`,
        })),
        ...(businesses.length === 0 && {
          hint: "Aucune entreprise. Créez-en une avec create_business après avoir demandé son nom, sa forme juridique, sa date de début d'activité et son type d'activité.",
        }),
      };
    },
  });

  define({
    name: "get_business",
    title: "Voir une entreprise",
    description:
      "Paramètres d'une entreprise : coordonnées, informations bancaires, légales et fiscales.",
    effect: "read",
    input: z.object({ business_id: businessId }),
    run: async ({ business_id }) => {
      const business = (await listBusinesses(ctx)).find(({ id }) => id === business_id);
      if (!business) throw new ServiceError("Entreprise introuvable", 404);
      return {
        ...presentBusiness(business),
        role: business.role,
        settings_url: `${origin}${businessPath(business_id, "/settings")}`,
      };
    },
  });

  define({
    name: "get_dashboard",
    title: "Voir le tableau de bord",
    description:
      "Vue d'ensemble d'une entreprise : chiffre d'affaires encaissé (année et trimestre), factures à encaisser et en retard, nombre de clients, documents récents, obligations de l'année et, pour une micro-entreprise, plafond, cotisations et déclaration de la période en cours. Montants en euros.",
    effect: "read",
    input: z.object({ business_id: businessId }),
    run: async ({ business_id }) => {
      const { business, clientCount, recentInvoices, revenue, receivables, obligations, micro } =
        await getDashboard(ctx, business_id);
      return {
        company_name: business.company_name,
        revenue: {
          year: revenue.year,
          year_to_date: round2(revenue.yearToDate),
          quarter: revenue.quarterLabel,
          quarter_to_date: round2(revenue.quarter),
        },
        receivables: {
          outstanding: round2(receivables.outstanding),
          outstanding_count: receivables.outstandingCount,
          overdue: round2(receivables.overdue),
          overdue_count: receivables.overdueCount,
        },
        client_count: clientCount,
        recent_documents: recentInvoices.map((doc) => ({
          id: doc.id,
          reference: doc.reference,
          type: doc.document_type,
          date: doc.invoice_date,
          status: doc.status,
          client_name: (doc.clients as unknown as { name: string } | null)?.name ?? null,
        })),
        obligations: presentObligations(obligations),
        micro_entreprise: micro && {
          ceiling: presentPlafond(micro.plafond),
          current_period: presentPeriod(micro.cotisations.periodSummary),
          declaration: presentDeclaration(micro.declaration),
          charges: presentCharges(micro.charges),
        },
        url: `${origin}${businessPath(business_id)}`,
      };
    },
  });

  define({
    name: "create_business",
    title: "Créer une entreprise",
    description:
      "Crée une entreprise dont l'utilisateur devient propriétaire. Demandez-lui le nom, la forme juridique, la date de début d'activité et le type d'activité : ces réglages déterminent les taux de cotisation.",
    effect: "add",
    input: createBusinessSchema.pick({ company_name: true }).extend(createBusinessSchema.shape.fiscal.shape),
    run: async ({ company_name, ...fiscal }) => {
      const { id } = await createBusiness(ctx, { company_name, fiscal });
      return { id, company_name, url: `${origin}${businessPath(id)}` };
    },
  });

  /** One tool per settings tab; each changes only the fields it is given. */
  const defineSettings = <Shape extends z.ZodRawShape>(
    section: keyof UpdateBusinessInput,
    schema: z.ZodObject<Shape>,
    tool: { name: string; title: string; description: string }
  ) =>
    define({
      ...tool,
      description: `${tool.description} Seuls les champs fournis changent ; null efface un champ. Réservé aux propriétaires et administrateurs.`,
      effect: "change",
      input: z.object({ business_id: businessId, ...schema.shape } as z.ZodRawShape),
      run: async ({ business_id, ...fields }) => {
        const business = await updateBusiness(ctx, business_id as string, {
          [section]: fields,
        } as UpdateBusinessInput);
        return presentBusiness(business);
      },
    });

  defineSettings("company", companySchema, {
    name: "update_company_info",
    title: "Modifier les coordonnées",
    description:
      "Modifie le nom, l'adresse, le téléphone, l'email ou la devise par défaut de l'entreprise, repris sur ses documents.",
  });
  defineSettings("banking", bankingSchema, {
    name: "update_banking_info",
    title: "Modifier les coordonnées bancaires",
    description:
      "Modifie la banque, le RIB, l'IBAN ou le BIC imprimés sur les factures : les clients paieront sur ce compte. Uniquement sur demande directe de l'utilisateur, après lui avoir relu les nouvelles valeurs.",
  });
  defineSettings("legal", legalSchema, {
    name: "update_legal_info",
    title: "Modifier les informations légales",
    description:
      "Modifie les mentions légales imprimées sur les documents : SIRET, SIREN, RCS, APE, n° de TVA, capital social…",
  });
  defineSettings("fiscal", fiscalSchema, {
    name: "update_fiscal_settings",
    title: "Modifier les paramètres fiscaux",
    description:
      "Modifie la forme juridique, l'activité ou la fréquence de déclaration. Les cotisations de toutes les périodes sont recalculées avec ces réglages.",
  });
}
