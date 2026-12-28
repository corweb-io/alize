import { z } from "zod";
import { SUPPORTED_CURRENCIES } from "@/lib/utils/format";
import { LEGAL_FORMS } from "@/lib/finance/legal-forms";
import type { ActivityType, LegalForm } from "@/lib/types/database";

/**
 * Input rules shared by the app's API routes and the MCP tools. Descriptions
 * are what assistants read to fill in the fields.
 */

const CURRENCY_CODES = SUPPORTED_CURRENCIES.map((c) => c.code) as [
  (typeof SUPPORTED_CURRENCIES)[number]["code"],
  ...(typeof SUPPORTED_CURRENCIES)[number]["code"][],
];

export const idSchema = z.guid("Identifiant invalide");

export const isoDateSchema = z.iso.date("Date invalide (format AAAA-MM-JJ)");

const optionalText = z.string().trim().max(5000).nullish();

const hasTwoDecimals = (value: number) =>
  Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;

const twoDecimals = z
  .number("Montant invalide")
  .refine(hasTwoDecimals, "Deux décimales maximum");

const positiveAmount = twoDecimals.positive("Le montant doit être supérieur à 0");
const nonNegativeAmount = twoDecimals.min(0, "Le montant ne peut pas être négatif");

export const currencySchema = z.enum(CURRENCY_CODES, "Devise non prise en charge");

// --- Clients ---------------------------------------------------------------

export const createClientSchema = z.object({
  name: z.string("Le nom est obligatoire").trim().min(1, "Le nom est obligatoire"),
  address: optionalText.describe("Adresse postale, imprimée sur les documents"),
  reference: optionalText.describe(
    "Référence du client. À laisser vide : le numéro suivant (C-000001…) est attribué automatiquement"
  ),
});

export const updateClientSchema = z.object({
  name: z.string().trim().min(1, "Le nom est obligatoire").optional(),
  address: optionalText.describe("Adresse postale ; null pour l'effacer"),
  reference: z
    .string()
    .trim()
    .min(1, "La référence ne peut pas être vide")
    .optional()
    .describe("Nouvelle référence, unique dans l'entreprise"),
});

// --- Invoices and quotes ---------------------------------------------------

export const itemSchema = z
  .object({
    description: z
      .string("Chaque ligne doit avoir une description")
      .trim()
      .min(1, "Chaque ligne doit avoir une description"),
    additional_info: optionalText.describe("Précision imprimée sous la description"),
    unit_price_ht: twoDecimals.describe(
      "Prix unitaire hors taxes, dans la devise du document. Négatif pour une remise"
    ),
    quantity: twoDecimals.describe("Quantité, nombre d'heures ou de jours"),
    unit: z
      .enum(["unit", "hour", "day"], "Unité invalide")
      .default("unit")
      .describe("Ce que compte la quantité : unit (unités), hour (heures) ou day (jours)"),
  })
  .refine(
    (item) => Math.round(item.unit_price_ht * item.quantity * 100) !== 0,
    "Le total d'une ligne ne peut pas être nul"
  );

const itemsSchema = z
  .array(itemSchema)
  .min(1, "Ajoutez au moins une ligne valide")
  .max(200, "200 lignes maximum");

const clientId = z
  .guid("Veuillez sélectionner un client")
  .describe("Identifiant (id) du client, dans la même entreprise");

const documentFields = {
  client_reference: optionalText.describe(
    "Référence client imprimée sur le document. Par défaut, celle du client"
  ),
  payment_method: z
    .string()
    .trim()
    .min(1)
    .max(50)
    .optional()
    .describe("Virement, Chèque, Espèces ou Carte. Par défaut : Virement"),
  currency: currencySchema
    .optional()
    .describe("Devise du document. Par défaut, celle de l'entreprise"),
  vat_applicable: z
    .boolean()
    .optional()
    .describe(
      "true pour ajouter 20 % de TVA. Par défaut false : pas de TVA à Saint-Barthélemy"
    ),
  vat_article: optionalText.describe(
    "Mention d'exonération imprimée quand la TVA n'est pas applicable, ex. « art. 293 B du CGI »"
  ),
  notes: optionalText.describe("Notes imprimées sur le document"),
};

const servicePeriod = optionalText.describe(
  "Date ou période de la prestation, en texte libre, ex. « octobre 2026 »"
);

export const createQuoteSchema = z.object({
  client_id: clientId,
  items: itemsSchema,
  invoice_date: isoDateSchema.optional().describe("Date du devis. Par défaut : aujourd'hui"),
  due_date: isoDateSchema
    .optional()
    .describe("Valable jusqu'au. Par défaut : 30 jours après la date du devis"),
  ...documentFields,
});

export const createInvoiceSchema = createQuoteSchema.extend({
  invoice_date: isoDateSchema.optional().describe("Date de facturation. Par défaut : aujourd'hui"),
  due_date: isoDateSchema
    .optional()
    .describe("Date d'échéance. Par défaut : 30 jours après la date de facturation"),
  service_period: servicePeriod,
});

const reference = z
  .string()
  .trim()
  .min(1, "La référence est obligatoire")
  .optional()
  .describe(
    "Nouvelle référence, unique dans l'entreprise. Sans ce champ, la référence ne change pas ; la numérotation doit rester continue"
  );

// The descriptions of a creation mention defaults, which don't apply here:
// a field left out keeps its value.
export const updateQuoteSchema = createQuoteSchema.partial().extend({
  reference,
  invoice_date: isoDateSchema.optional().describe("Date du devis"),
  due_date: isoDateSchema.optional().describe("Valable jusqu'au"),
  client_reference: documentFields.client_reference.describe(
    "Référence client imprimée sur le document"
  ),
  payment_method: documentFields.payment_method.describe("Virement, Chèque, Espèces ou Carte"),
  currency: documentFields.currency.describe("Devise du document"),
  vat_applicable: documentFields.vat_applicable.describe(
    "true pour ajouter 20 % de TVA, false pour l'enlever"
  ),
  items: itemsSchema
    .optional()
    .describe("Remplace TOUTES les lignes : celles qui ne sont pas fournies sont supprimées"),
});

export const updateInvoiceSchema = updateQuoteSchema.extend({
  invoice_date: isoDateSchema.optional().describe("Date de facturation"),
  due_date: isoDateSchema.optional().describe("Date d'échéance"),
  service_period: servicePeriod,
});

export type ItemInput = z.infer<typeof itemSchema>;
export type CreateDocumentInput = z.infer<typeof createInvoiceSchema>;
export type UpdateDocumentInput = z.infer<typeof updateInvoiceSchema>;

export const paymentSchema = z.object({
  amount: positiveAmount.describe("Montant TTC encaissé, dans la devise de la facture"),
  paid_on: isoDateSchema.describe(
    "Date d'encaissement réelle (AAAA-MM-JJ). Elle rattache le chiffre d'affaires au trimestre CPS"
  ),
  payment_method: optionalText.describe("Par défaut, le mode de paiement de la facture"),
  note: optionalText,
});

export const updatePaymentSchema = paymentSchema
  .omit({ payment_method: true })
  .partial();

export const creditNoteSchema = z.object({
  issue_date: isoDateSchema.optional().describe("Date de l'avoir. Par défaut : aujourd'hui"),
  reason: optionalText.describe("Motif, imprimé sur l'avoir"),
});

// --- Businesses ------------------------------------------------------------

export const companySchema = z.object({
  company_name: optionalText.describe("Nom de l'entreprise"),
  address: optionalText,
  phone: optionalText,
  email: optionalText,
  default_currency: currencySchema.optional().describe("Devise par défaut des nouveaux documents"),
});

export const bankingSchema = z.object({
  bank_name: optionalText,
  RIB: optionalText,
  IBAN: optionalText,
  BIC: optionalText,
});

export const legalSchema = z.object({
  siret: optionalText,
  siren: optionalText,
  rcs: optionalText.describe("Ville du greffe. Vide si non immatriculé au RCS"),
  ape_naf: optionalText.describe("Code APE/NAF, ex. 6201Z"),
  tva_number: optionalText.describe(
    "N° de TVA intracommunautaire, uniquement si l'administration en a attribué un"
  ),
  service_type: optionalText.describe("Type de prestation, ex. « Prestation de service »"),
  late_payment_notice: optionalText.describe("Mentions complémentaires, facultatives"),
  share_capital: nonNegativeAmount
    .nullish()
    .describe("Capital social en euros. Sociétés uniquement (EURL, SARL, SASU, SAS, SCI)"),
});

const LEGAL_FORM_VALUES = Object.keys(LEGAL_FORMS) as [LegalForm, ...LegalForm[]];
const ACTIVITY_TYPES: [ActivityType, ...ActivityType[]] = [
  "vente_bic",
  "prestations_bic",
  "prestations_bnc",
  "location_meublee",
];

export const fiscalSchema = z.object({
  legal_form: z
    .enum(LEGAL_FORM_VALUES, "Forme juridique invalide")
    .optional()
    .describe(
      "Forme juridique : ei_micro (micro-entreprise), ei_reel (EI au réel), eurl, sarl, sasu, sas ou sci"
    ),
  is_majority_manager: z
    .boolean()
    .optional()
    .describe("SARL uniquement : le gérant est-il majoritaire ?"),
  // The settings form can clear the date.
  activity_start_date: isoDateSchema
    .or(z.literal(""))
    .optional()
    .describe("Date de début d'activité (AAAA-MM-JJ)"),
  activity_type: z
    .enum(ACTIVITY_TYPES, "Type d'activité invalide")
    .optional()
    .describe(
      "vente_bic (vente de marchandises), prestations_bic (services commerciaux ou artisanaux), prestations_bnc (autres services, libéral) ou location_meublee. Sans objet pour une SCI"
    ),
  declaration_frequency: z
    .enum(["monthly", "quarterly"], "Fréquence de déclaration invalide")
    .optional()
    .describe("Micro-entreprise : déclaration CPS mensuelle (monthly) ou trimestrielle (quarterly)"),
  versement_liberatoire: z
    .boolean()
    .optional()
    .describe("Micro-entreprise : option pour le versement libératoire de l'impôt sur le revenu"),
  employee_count: z.number().int().min(0).optional().describe("Nombre de salariés"),
  is_artisan: z
    .boolean()
    .optional()
    .describe("Activité artisanale (barème TED majoré). Uniquement avec prestations_bic"),
});

export const updateBusinessSchema = z.object({
  company: companySchema.optional(),
  banking: bankingSchema.optional(),
  legal: legalSchema.optional(),
  fiscal: fiscalSchema.optional(),
});

export type UpdateBusinessInput = z.infer<typeof updateBusinessSchema>;

export const createBusinessSchema = z.object({
  company_name: z
    .string("Le nom de l'entreprise est obligatoire")
    .trim()
    .min(1, "Le nom de l'entreprise est obligatoire"),
  fiscal: fiscalSchema.extend({
    legal_form: z
      .enum(LEGAL_FORM_VALUES, "La forme juridique est obligatoire")
      .describe(
        "Forme juridique : ei_micro (micro-entreprise), ei_reel (EI au réel), eurl, sarl, sasu, sas ou sci"
      ),
    activity_start_date: isoDateSchema.describe("Date de début d'activité (AAAA-MM-JJ)"),
  }),
});

// --- Cotisations and obligations -------------------------------------------

export const reserveSchema = z.object({
  amount_set_aside: nonNegativeAmount
    .optional()
    .describe("Montant total mis de côté pour la période, en euros (remplace la valeur actuelle)"),
  amount_paid: nonNegativeAmount
    .optional()
    .describe("Montant total versé à la CPS pour la période, en euros (remplace la valeur actuelle)"),
  notes: optionalText,
});

export const declarationSchema = z.object({
  declared_turnover: nonNegativeAmount
    .nullish()
    .describe(
      "Chiffre d'affaires déclaré à la CPS, en euros. Par défaut, le CA encaissé de la période, arrondi à l'euro"
    ),
});

export const obligationTypeSchema = z
  .enum(["cfae", "ted"], "Obligation inconnue")
  .describe("cfae (contribution forfaitaire annuelle) ou ted (taxe d'élimination des déchets)");

export const obligationSchema = z.object({
  amount_due: nonNegativeAmount.optional().describe("Montant dû, en euros"),
  amount_paid: nonNegativeAmount
    .optional()
    .describe("Montant total payé, en euros (remplace la valeur actuelle)"),
  paid_at: isoDateSchema
    .or(z.literal(""))
    .nullish()
    .describe("Date de paiement (AAAA-MM-JJ) ; null pour l'effacer"),
  notes: optionalText,
});
