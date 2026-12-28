import { z } from "zod";
import { businessPath } from "@/lib/business-path";
import { getVatExemptionMention } from "@/lib/finance/legal-forms";
import { renderDocumentPdf } from "@/lib/invoices/render-pdf";
import {
  convertQuote,
  createCreditNote,
  createDocument,
  deleteDocument,
  duplicateInvoice,
  getDocument,
  listDocuments,
  updateDocument,
  type DocumentDetail,
  type DocumentType,
} from "@/lib/services/documents";
import {
  createInvoiceSchema,
  createQuoteSchema,
  creditNoteSchema,
  idSchema,
  updateInvoiceSchema,
  updateQuoteSchema,
} from "@/lib/services/schemas";
import { getDocumentStatusLabel } from "@/lib/utils/labels";
import { businessId, paging, RawResult, round2, type ToolContext } from "../tool";

export const invoiceId = idSchema.describe("Identifiant (id) de la facture, donné par list_invoices");
const quoteId = idSchema.describe("Identifiant (id) du devis, donné par list_quotes");

const INVOICE_TYPES: DocumentType[] = ["invoice", "credit_note"];

const statusLabel = (status: string, type: string) =>
  getDocumentStatusLabel(status, type === "quote" ? "quote" : "invoice");

type ListedDocument = Awaited<ReturnType<typeof listDocuments>>["documents"][number];

export function presentListedDocument(doc: ListedDocument) {
  return {
    id: doc.id,
    type: doc.document_type,
    reference: doc.reference,
    client_id: doc.client_id,
    client_name: doc.client_name,
    date: doc.invoice_date,
    due_date: doc.due_date,
    status: doc.status,
    status_label: statusLabel(doc.status, doc.document_type),
    currency: doc.currency,
    total_ttc: doc.totalTTC,
    ...(doc.document_type === "invoice" && {
      paid: doc.paidTotal,
      remaining: doc.remaining,
    }),
    ...(doc.document_type === "quote" && {
      converted_to_invoice_id: doc.converted_to_invoice_id,
    }),
  };
}

export function documentUrl(origin: string, doc: { id: string; business_id: string }, type: string) {
  const section = type === "quote" ? "quotes" : "invoices";
  return `${origin}${businessPath(doc.business_id, `/${section}/${doc.id}`)}`;
}

export function presentDocument(detail: DocumentDetail, origin: string) {
  const { doc, status, items, client, payments, linked, totalHT, totalTTC } = detail;
  const type = doc.document_type ?? "invoice";
  return {
    id: doc.id,
    type,
    reference: doc.reference,
    version: doc.version,
    status,
    status_label: statusLabel(status, type),
    client,
    client_reference: doc.client_reference,
    invoice_date: doc.invoice_date,
    due_date: doc.due_date,
    service_period: doc.service_period,
    payment_method: doc.payment_method,
    currency: doc.currency,
    items: items.map((item) => ({
      description: item.description,
      additional_info: item.additional_info,
      unit_price_ht: Number(item.unit_price_ht),
      quantity: Number(item.quantity),
      unit: item.unit,
      total_ht: Number(item.total_ht),
    })),
    total_ht: totalHT,
    vat_applicable: Boolean(doc.vat_applicable),
    vat: round2(totalTTC - totalHT),
    vat_article: doc.vat_article,
    vat_mention: doc.vat_applicable ? null : getVatExemptionMention(doc.vat_article),
    total_ttc: totalTTC,
    notes: doc.notes,
    ...(type === "invoice" && {
      paid: detail.paidTotal,
      remaining: detail.remaining,
      payments: payments.map((payment) => ({
        id: payment.id,
        amount: Number(payment.amount),
        paid_on: payment.paid_on,
        payment_method: payment.payment_method,
        note: payment.note,
      })),
      cancelled_by_credit_note: linked,
    }),
    ...(type === "credit_note" && { cancels_invoice: linked }),
    ...(type === "quote" && { converted_to_invoice_id: doc.converted_to_invoice_id ?? null }),
    url: documentUrl(origin, doc, type),
    pdf_url: `${origin}/api/invoices/${doc.id}/pdf`,
  };
}

export function registerDocumentTools({ ctx, origin, define }: ToolContext) {
  const show = async (id: string, types: DocumentType[], business: string) =>
    presentDocument(await getDocument(ctx, id, types, business), origin);

  // --- Reading -------------------------------------------------------------

  define({
    name: "list_invoices",
    title: "Lister les factures et avoirs",
    description:
      "Factures et avoirs d'une entreprise, du plus récent au plus ancien, avec le montant payé et le reste à payer. Filtres : statut, client, type.",
    effect: "read",
    input: z.object({
      business_id: businessId,
      status: z
        .enum(["draft", "sent", "overdue", "paid", "cancelled"])
        .optional()
        .describe(
          "draft (brouillon), sent (envoyée, non échue), overdue (en retard), paid (payée) ou cancelled (annulée par un avoir)"
        ),
      type: z
        .enum(["invoice", "credit_note"])
        .optional()
        .describe("invoice (factures) ou credit_note (avoirs). Par défaut, les deux"),
      client_id: idSchema.optional().describe("Limiter à un client"),
      ...paging,
    }),
    run: async ({ business_id, type, client_id, ...options }) => {
      const { documents, total } = await listDocuments(ctx, business_id, {
        ...options,
        types: type ? [type] : INVOICE_TYPES,
        clientId: client_id,
      });
      return { total, invoices: documents.map((doc) => presentListedDocument(doc)) };
    },
  });

  define({
    name: "list_quotes",
    title: "Lister les devis",
    description: "Devis d'une entreprise, du plus récent au plus ancien.",
    effect: "read",
    input: z.object({
      business_id: businessId,
      status: z
        .enum(["draft", "sent", "accepted", "declined"])
        .optional()
        .describe("Un devis converti en facture passe à accepted"),
      client_id: idSchema.optional().describe("Limiter à un client"),
      ...paging,
    }),
    run: async ({ business_id, client_id, ...options }) => {
      const { documents, total } = await listDocuments(ctx, business_id, {
        ...options,
        types: ["quote"],
        clientId: client_id,
      });
      return { total, quotes: documents.map((doc) => presentListedDocument(doc)) };
    },
  });

  define({
    name: "get_invoice",
    title: "Voir une facture ou un avoir",
    description: "Détail d'une facture ou d'un avoir : lignes, totaux, paiements, document lié.",
    effect: "read",
    input: z.object({ business_id: businessId, invoice_id: invoiceId }),
    run: ({ business_id, invoice_id }) => show(invoice_id, INVOICE_TYPES, business_id),
  });

  define({
    name: "get_quote",
    title: "Voir un devis",
    description: "Détail d'un devis : lignes, totaux et facture issue de sa conversion.",
    effect: "read",
    input: z.object({ business_id: businessId, quote_id: quoteId }),
    run: ({ business_id, quote_id }) => show(quote_id, ["quote"], business_id),
  });

  define({
    name: "get_document_pdf",
    title: "Obtenir le PDF",
    description:
      "Lien de téléchargement du PDF d'une facture, d'un avoir ou d'un devis. Le lien s'ouvre dans le navigateur où l'utilisateur est connecté à Alizé ; il ne fonctionne pas pour son client. include_file joint aussi le fichier au résultat, pour les assistants qui savent transmettre un fichier.",
    effect: "read",
    input: z.object({
      business_id: businessId,
      document_id: idSchema.describe("Identifiant (id) de la facture, de l'avoir ou du devis"),
      include_file: z
        .boolean()
        .default(false)
        .describe("true pour joindre aussi le PDF (encodé en base64)"),
    }),
    run: async ({ business_id, document_id, include_file }) => {
      const { doc } = await getDocument(
        ctx,
        document_id,
        ["invoice", "credit_note", "quote"],
        business_id
      );
      const url = `${origin}/api/invoices/${document_id}/pdf`;
      const info = { reference: doc.reference, download_url: url };
      if (!include_file) return info;

      const { filename, content } = await renderDocumentPdf(ctx, document_id, business_id);
      return new RawResult([
        { type: "text", text: JSON.stringify({ ...info, filename }) },
        {
          type: "resource",
          resource: {
            uri: url,
            mimeType: "application/pdf",
            blob: content.toString("base64"),
          },
        },
      ]);
    },
  });

  // --- Invoices ------------------------------------------------------------

  define({
    name: "create_invoice",
    title: "Créer une facture",
    description:
      "Crée une facture en brouillon, numérotée automatiquement. Les totaux sont calculés par Alizé. Récapitulez le client, les lignes et le total à l'utilisateur avant de créer.",
    effect: "add",
    input: createInvoiceSchema.extend({ business_id: businessId }),
    run: async ({ business_id, ...input }) => {
      const { id } = await createDocument(ctx, business_id, "invoice", input);
      return show(id, ["invoice"], business_id);
    },
  });

  define({
    name: "update_invoice",
    title: "Modifier une facture",
    description:
      "Modifie les champs fournis d'une facture. items remplace toutes les lignes : lisez d'abord la facture avec get_invoice. Une facture annulée ne peut plus être modifiée ; pour une facture déjà envoyée au client, préférez l'annuler par un avoir et en refaire une.",
    effect: "change",
    input: updateInvoiceSchema.extend({ business_id: businessId, invoice_id: invoiceId }),
    run: async ({ business_id, invoice_id, ...input }) => {
      await updateDocument(ctx, invoice_id, input, { types: ["invoice"], businessId: business_id });
      return show(invoice_id, ["invoice"], business_id);
    },
  });

  define({
    name: "delete_invoice",
    title: "Supprimer une facture",
    description:
      "Supprime définitivement une facture, ses lignes et ses paiements. À réserver aux brouillons jamais envoyés : pour une facture déjà émise, utilisez cancel_invoice. Une facture annulée ou un avoir ne peut pas être supprimé.",
    effect: "change",
    input: z.object({ business_id: businessId, invoice_id: invoiceId }),
    run: async ({ business_id, invoice_id }) => ({
      deleted: true,
      ...(await deleteDocument(ctx, invoice_id, { types: ["invoice"], businessId: business_id })),
    }),
  });

  define({
    name: "duplicate_invoice",
    title: "Dupliquer une facture",
    description:
      "Crée un nouveau brouillon avec le même client et les mêmes lignes, daté d'aujourd'hui, échéance à 30 jours.",
    effect: "add",
    input: z.object({ business_id: businessId, invoice_id: invoiceId }),
    run: async ({ business_id, invoice_id }) => {
      const { id } = await duplicateInvoice(ctx, invoice_id, business_id);
      return show(id, ["invoice"], business_id);
    },
  });

  define({
    name: "cancel_invoice",
    title: "Annuler une facture par un avoir",
    description:
      "Annule une facture en émettant un avoir numéroté du même montant. Irréversible. Refusé si la facture a des paiements ou est déjà annulée.",
    effect: "change",
    input: creditNoteSchema.extend({ business_id: businessId, invoice_id: invoiceId }),
    run: async ({ business_id, invoice_id, ...input }) => {
      const { id } = await createCreditNote(ctx, invoice_id, input, business_id);
      return { credit_note: await show(id, ["credit_note"], business_id) };
    },
  });

  // --- Quotes --------------------------------------------------------------

  define({
    name: "create_quote",
    title: "Créer un devis",
    description:
      "Crée un devis en brouillon, numéroté automatiquement. Récapitulez le client, les lignes et le total à l'utilisateur avant de créer.",
    effect: "add",
    input: createQuoteSchema.extend({ business_id: businessId }),
    run: async ({ business_id, ...input }) => {
      const { id } = await createDocument(ctx, business_id, "quote", input);
      return show(id, ["quote"], business_id);
    },
  });

  define({
    name: "update_quote",
    title: "Modifier un devis",
    description:
      "Modifie les champs fournis d'un devis. items remplace toutes les lignes : lisez d'abord le devis avec get_quote. Un devis converti en facture ne peut plus être modifié.",
    effect: "change",
    input: updateQuoteSchema.extend({ business_id: businessId, quote_id: quoteId }),
    run: async ({ business_id, quote_id, ...input }) => {
      await updateDocument(ctx, quote_id, input, { types: ["quote"], businessId: business_id });
      return show(quote_id, ["quote"], business_id);
    },
  });

  define({
    name: "delete_quote",
    title: "Supprimer un devis",
    description: "Supprime définitivement un devis et ses lignes.",
    effect: "change",
    input: z.object({ business_id: businessId, quote_id: quoteId }),
    run: async ({ business_id, quote_id }) => ({
      deleted: true,
      ...(await deleteDocument(ctx, quote_id, { types: ["quote"], businessId: business_id })),
    }),
  });

  define({
    name: "convert_quote_to_invoice",
    title: "Convertir un devis en facture",
    description:
      "Crée une facture en brouillon à partir d'un devis, datée d'aujourd'hui, et marque le devis comme accepté. Un devis ne se convertit qu'une fois.",
    effect: "add",
    input: z.object({ business_id: businessId, quote_id: quoteId }),
    run: async ({ business_id, quote_id }) => {
      const { id } = await convertQuote(ctx, quote_id, business_id);
      return show(id, ["invoice"], business_id);
    },
  });
}
