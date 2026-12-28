import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import {
  invoiceTotalTTC,
  loadInvoiceBalance,
  roundCents,
  summarizePayments,
} from "@/lib/invoices/payments";
import type { Invoice, InvoiceItem, InvoicePayment } from "@/lib/types/database";
import { addDays, isFutureDate, todayInStBarth } from "@/lib/utils/dates";
import { calculateInvoiceStatus, isIssued, isOverdue } from "@/lib/utils/invoice-status";
import { getClient } from "./clients";
import { requireEditor, type ServiceContext } from "./context";
import { ServiceError, fromDbError } from "./errors";
import { fetchPage } from "./paging";
import type {
  CreateDocumentInput,
  ItemInput,
  UpdateDocumentInput,
  creditNoteSchema,
  paymentSchema,
  updatePaymentSchema,
} from "./schemas";

export type DocumentType = NonNullable<Invoice["document_type"]>;

const NOT_FOUND: Record<DocumentType, string> = {
  invoice: "Facture introuvable",
  quote: "Devis introuvable",
  credit_note: "Avoir introuvable",
};

const CANCELLED = "Cette facture est annulée par un avoir";

/** Errors raised by the SQL functions, by message. */
const DB_RULES: Record<string, [message: string, status: number]> = {
  document_not_found: ["Document introuvable", 404],
  credit_note_immutable: ["Un avoir ne peut pas être modifié", 409],
  invoice_cancelled: ["Une facture annulée par un avoir ne peut pas être modifiée", 409],
  quote_converted: ["Ce devis a été converti en facture et ne peut plus être modifié", 409],
  items_required: ["Ajoutez au moins une ligne valide", 400],
  invoice_not_found: ["Facture introuvable", 404],
  invoice_already_cancelled: ["Cette facture est déjà annulée par un avoir", 409],
  invoice_has_payments: [
    "Cette facture a des paiements enregistrés : supprimez-les avant de l'annuler",
    409,
  ],
  issued_invoice: [
    "Une facture émise ne peut pas être supprimée : annulez-la par un avoir (supprimez d'abord ses paiements, s'il y en a)",
    409,
  ],
};

function fromDocumentError(error: { code?: string; message: string }, fallback?: string) {
  const rule = Object.entries(DB_RULES).find(([code]) => error.message.includes(code));
  return rule ? new ServiceError(...rule[1]) : fromDbError(error, fallback);
}

/** Status shown to the user: an unpaid document past its due date is overdue. */
export function displayStatus(
  doc: Pick<Invoice, "status" | "due_date" | "document_type">
): string {
  return doc.document_type === "invoice" && isOverdue(doc.due_date, doc.status)
    ? "overdue"
    : doc.status;
}

async function findDocument(
  supabase: SupabaseClient,
  id: string,
  types: DocumentType[],
  businessId?: string
): Promise<Invoice> {
  let query = supabase.from("invoices").select("*").eq("id", id).in("document_type", types);
  if (businessId) query = query.eq("business_id", businessId);
  const { data, error } = await query.maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw new ServiceError(NOT_FOUND[types[0]], 404);
  return data as Invoice;
}

async function loadItems(supabase: SupabaseClient, id: string): Promise<InvoiceItem[]> {
  const { data, error } = await supabase
    .from("invoice_items")
    .select("*")
    .eq("invoice_id", id)
    .order("order_index");
  if (error) throw fromDbError(error);
  return data as InvoiceItem[];
}

// --- Reading ---------------------------------------------------------------

export interface ListDocumentsOptions {
  types: DocumentType[];
  status?: string;
  clientId?: string;
  limit?: number;
  offset?: number;
}

export async function listDocuments(
  { supabase }: ServiceContext,
  businessId: string,
  { types, status, clientId, limit = 50, offset = 0 }: ListDocumentsOptions
) {
  let query = supabase
    .from("invoices")
    .select(
      "id, reference, document_type, client_id, invoice_date, due_date, status, currency, vat_applicable, converted_to_invoice_id, clients(name), invoice_items(total_ht), invoice_payments(amount)",
      { count: "exact" }
    )
    .eq("business_id", businessId)
    .in("document_type", types)
    .order("created_at", { ascending: false })
    .order("id");

  if (clientId) query = query.eq("client_id", clientId);

  if (status && types.includes("invoice")) {
    // Overdue is derived from the due date (see isOverdue).
    const today = todayInStBarth();
    if (status === "overdue") {
      query = query
        .eq("document_type", "invoice")
        .not("status", "in", "(draft,paid,cancelled)")
        .lt("due_date", today);
    } else if (status === "sent") {
      query = query.eq("document_type", "invoice").eq("status", status).gte("due_date", today);
    } else {
      query = query.eq("status", status);
    }
  } else if (status) {
    query = query.eq("status", status);
  }

  const { data, count, error } = await fetchPage(query, offset, limit);
  if (error) throw fromDbError(error);

  const documents = (data ?? []).map((doc) => {
    const totalTTC = invoiceTotalTTC(doc.invoice_items, Boolean(doc.vat_applicable));
    const { paidTotal, remaining } = summarizePayments(doc.invoice_payments, totalTTC);
    const client = doc.clients as unknown as { name: string } | null;
    return {
      ...doc,
      status: displayStatus(doc),
      client_name: client?.name ?? null,
      totalTTC,
      paidTotal,
      remaining,
    };
  });
  return { documents, total: count ?? documents.length };
}

export async function getDocument(
  { supabase }: ServiceContext,
  id: string,
  types: DocumentType[],
  businessId?: string
) {
  const doc = await findDocument(supabase, id, types, businessId);
  const [items, client, payments, linked] = await Promise.all([
    loadItems(supabase, id),
    supabase.from("clients").select("id, reference, name, address").eq("id", doc.client_id).single(),
    supabase.from("invoice_payments").select("*").eq("invoice_id", id).order("paid_on"),
    // The invoice a credit note cancels, or the credit note of an invoice.
    doc.document_type === "quote"
      ? null
      : supabase
          .from("invoices")
          .select("id, reference, invoice_date")
          .eq(
            doc.document_type === "credit_note" ? "id" : "credited_invoice_id",
            doc.document_type === "credit_note" ? doc.credited_invoice_id! : id
          )
          .maybeSingle(),
  ]);
  if (client.error) throw fromDbError(client.error);
  if (payments.error) throw fromDbError(payments.error);
  if (linked?.error) throw fromDbError(linked.error);

  const totalHT = roundCents(items.reduce((sum, item) => sum + Number(item.total_ht), 0));
  const totalTTC = invoiceTotalTTC(items, Boolean(doc.vat_applicable));
  const list = payments.data as InvoicePayment[];

  return {
    doc,
    status: displayStatus(doc),
    items,
    client: client.data,
    payments: list,
    linked: linked?.data ?? null,
    totalHT,
    totalTTC,
    ...summarizePayments(list, totalTTC),
  };
}

export type DocumentDetail = Awaited<ReturnType<typeof getDocument>>;

// --- Writing ---------------------------------------------------------------

/** Inserts a draft and its lines; the reference is assigned by a DB trigger. */
async function insertDocument(
  { supabase }: ServiceContext,
  header: Record<string, unknown>,
  items: (ItemInput | InvoiceItem)[]
): Promise<{ id: string; reference: string }> {
  const { data: created, error } = await supabase
    .from("invoices")
    .insert({ ...header, status: "draft" })
    .select("id, reference")
    .single();
  if (error) throw fromDbError(error);

  const { error: itemsError } = await supabase.from("invoice_items").insert(
    items.map((item, index) => ({
      invoice_id: created.id,
      description: item.description,
      additional_info: item.additional_info || null,
      unit_price_ht: item.unit_price_ht,
      quantity: item.quantity,
      unit: item.unit,
      total_ht: 0, // Computed by a DB trigger.
      order_index: index,
    }))
  );
  if (itemsError) {
    // Roll back the header so the number is reused by the next document.
    await supabase.from("invoices").delete().eq("id", created.id);
    throw fromDbError(itemsError);
  }
  return created;
}

/** Exemption mention used on the business's latest document that has one. */
async function lastVatArticle(supabase: SupabaseClient, businessId: string) {
  const { data } = await supabase
    .from("invoices")
    .select("vat_article")
    .eq("business_id", businessId)
    .not("vat_article", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.vat_article ?? null;
}

export async function createDocument(
  ctx: ServiceContext,
  businessId: string,
  type: "invoice" | "quote",
  input: CreateDocumentInput
) {
  const { supabase } = ctx;
  await requireEditor(ctx, businessId);
  const [client, business, vatArticle] = await Promise.all([
    getClient(ctx, input.client_id, businessId),
    supabase.from("businesses").select("default_currency").eq("id", businessId).single(),
    input.vat_article === undefined ? lastVatArticle(supabase, businessId) : input.vat_article,
  ]);
  const date = input.invoice_date ?? todayInStBarth();

  return insertDocument(
    ctx,
    {
      business_id: businessId,
      document_type: type,
      client_id: client.id,
      client_reference: input.client_reference || client.reference,
      invoice_date: date,
      due_date: input.due_date ?? addDays(date, 30),
      payment_method: input.payment_method ?? "Virement",
      currency: input.currency ?? business.data?.default_currency ?? "EUR",
      vat_applicable: input.vat_applicable ?? false,
      vat_article: vatArticle || null,
      service_period: (type === "invoice" && input.service_period) || null,
      notes: input.notes || null,
    },
    input.items
  );
}

/** Changes the given fields; `items`, when given, replaces every line. */
export async function updateDocument(
  ctx: ServiceContext,
  id: string,
  input: UpdateDocumentInput,
  { types = ["invoice", "quote"], businessId }: { types?: DocumentType[]; businessId?: string } = {}
) {
  const { supabase } = ctx;
  // Credit notes are looked up too, to say why they can't be edited.
  const doc = await findDocument(supabase, id, [...types, "credit_note"], businessId);
  await requireEditor(ctx, doc.business_id);

  const { items, ...fields } = input;
  if (fields.client_id) await getClient(ctx, fields.client_id, doc.business_id);
  if (doc.document_type === "quote") delete fields.service_period;

  const changes = Object.fromEntries(
    Object.entries(fields)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, value === "" ? null : value])
  );
  if (!Object.keys(changes).length && !items) {
    throw new ServiceError("Aucune modification demandée");
  }

  const { error } = await supabase.rpc("update_invoice_document", {
    p_invoice_id: id,
    p_fields: changes,
    p_items: items ?? null,
  });
  if (error) throw fromDocumentError(error, "Enregistrement impossible");
}

export async function deleteDocument(
  ctx: ServiceContext,
  id: string,
  { types = ["invoice", "quote"], businessId }: { types?: DocumentType[]; businessId?: string } = {}
) {
  const doc = await findDocument(ctx.supabase, id, [...types, "credit_note"], businessId);
  await requireEditor(ctx, doc.business_id);

  if (doc.document_type === "credit_note") {
    throw new ServiceError("Un avoir ne peut pas être supprimé", 409);
  }
  if (doc.status === "cancelled") {
    throw new ServiceError("Une facture annulée par un avoir ne peut pas être supprimée", 409);
  }
  if (isIssued(doc)) throw new ServiceError(...DB_RULES.issued_invoice);

  // Lines and payments are deleted by cascade.
  const { data, error } = await ctx.supabase
    .from("invoices")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw fromDocumentError(error, "Suppression impossible");
  if (!data.length) throw new ServiceError("Document introuvable", 404);
  return { reference: doc.reference };
}

/** Header fields a copy keeps, dated today. */
function copyHeader(source: Invoice) {
  const today = todayInStBarth();
  return {
    business_id: source.business_id,
    document_type: "invoice",
    version: "1.0",
    client_id: source.client_id,
    client_reference: source.client_reference,
    invoice_date: today,
    due_date: addDays(today, 30),
    payment_method: source.payment_method,
    currency: source.currency,
    vat_applicable: source.vat_applicable,
    vat_article: source.vat_article,
    notes: source.notes,
  };
}

export async function duplicateInvoice(ctx: ServiceContext, id: string, businessId?: string) {
  const source = await findDocument(ctx.supabase, id, ["invoice"], businessId);
  await requireEditor(ctx, source.business_id);
  return insertDocument(ctx, copyHeader(source), await loadItems(ctx.supabase, id));
}

export async function convertQuote(ctx: ServiceContext, id: string, businessId?: string) {
  const { supabase } = ctx;
  const quote = await findDocument(supabase, id, ["quote"], businessId);
  await requireEditor(ctx, quote.business_id);

  const alreadyConverted = (invoiceId?: string | null) =>
    new ServiceError("Ce devis a déjà été converti en facture", 409, { invoiceId });
  if (quote.converted_to_invoice_id) throw alreadyConverted(quote.converted_to_invoice_id);

  const invoice = await insertDocument(
    ctx,
    { ...copyHeader(quote), source_quote_id: quote.id },
    await loadItems(supabase, id)
  );

  // Only one of two simultaneous conversions can claim the quote.
  const { data: claimed, error } = await supabase
    .from("invoices")
    .update({
      status: "accepted",
      converted_to_invoice_id: invoice.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", quote.id)
    .is("converted_to_invoice_id", null)
    .select("id");
  if (error || !claimed.length) {
    await supabase.from("invoices").delete().eq("id", invoice.id);
    throw error ? fromDbError(error) : alreadyConverted();
  }
  return invoice;
}

/** Cancels an invoice by issuing a numbered credit note. Irreversible. */
export async function createCreditNote(
  ctx: ServiceContext,
  invoiceId: string,
  input: z.infer<typeof creditNoteSchema>,
  businessId?: string
): Promise<{ id: string; reference: string }> {
  const { supabase } = ctx;
  const invoice = await findDocument(supabase, invoiceId, ["invoice"], businessId);
  await requireEditor(ctx, invoice.business_id);

  const { data: creditNoteId, error } = await supabase.rpc("create_credit_note", {
    p_invoice_id: invoiceId,
    p_issue_date: input.issue_date ?? todayInStBarth(),
    p_reason: input.reason || null,
  });
  if (error) throw fromDocumentError(error, "Création de l'avoir impossible");

  const { data, error: loadError } = await supabase
    .from("invoices")
    .select("id, reference")
    .eq("id", creditNoteId)
    .single();
  if (loadError) throw fromDbError(loadError);
  return data;
}

// --- Status and payments ---------------------------------------------------
//
// Payment status is derived from invoice_payments (see the
// invoice_payments_sync trigger): marking an invoice paid records the
// remaining balance as one payment, marking it unpaid removes all payments.

async function requireBalance(ctx: ServiceContext, invoiceId: string, businessId?: string) {
  const balance = await loadInvoiceBalance(ctx.supabase, invoiceId);
  if (!balance || (businessId && balance.invoice.business_id !== businessId)) {
    throw new ServiceError("Facture introuvable", 404);
  }
  await requireEditor(ctx, balance.invoice.business_id);
  if (balance.invoice.status === "cancelled") throw new ServiceError(CANCELLED, 409);
  return balance;
}

function assertReceived(paidOn: string) {
  if (isFutureDate(paidOn)) {
    throw new ServiceError("La date d'encaissement ne peut pas être dans le futur");
  }
}

export async function markInvoiceSent(ctx: ServiceContext, id: string, businessId?: string) {
  const { invoice } = await requireBalance(ctx, id, businessId);
  if (invoice.status !== "draft") {
    throw new ServiceError("Seul un brouillon peut être marqué comme envoyé", 409);
  }
  const { error } = await ctx.supabase
    .from("invoices")
    .update({ status: "sent", updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw fromDbError(error);
  return { status: "sent" };
}

export async function markInvoicePaid(
  ctx: ServiceContext,
  id: string,
  paidOn: string,
  businessId?: string
) {
  assertReceived(paidOn);
  const { invoice, remaining } = await requireBalance(ctx, id, businessId);
  if (invoice.status === "paid" || remaining <= 0) {
    throw new ServiceError("Cette facture est déjà entièrement payée", 409);
  }
  const { error } = await ctx.supabase.from("invoice_payments").insert({
    invoice_id: id,
    business_id: invoice.business_id,
    amount: remaining,
    paid_on: paidOn,
    payment_method: invoice.payment_method,
  });
  if (error) throw fromDbError(error);
  return { status: "paid", amount: remaining };
}

export async function markInvoiceUnpaid(ctx: ServiceContext, id: string, businessId?: string) {
  const { invoice, payments } = await requireBalance(ctx, id, businessId);
  if (invoice.status !== "paid") {
    throw new ServiceError("Cette facture n'est pas marquée comme payée", 409);
  }
  if (payments.length > 0) {
    const { error } = await ctx.supabase.from("invoice_payments").delete().eq("invoice_id", id);
    if (error) throw fromDbError(error);
  }

  const status = calculateInvoiceStatus(invoice.due_date, "sent", false);
  const { error } = await ctx.supabase
    .from("invoices")
    .update({ status, paid_at: null, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw fromDbError(error);
  return { status, deletedPayments: payments.length };
}

const OVERPAID = "Le paiement dépasse le reste à payer";

export async function addPayment(
  ctx: ServiceContext,
  invoiceId: string,
  input: z.infer<typeof paymentSchema>,
  businessId?: string
): Promise<InvoicePayment> {
  assertReceived(input.paid_on);
  const { invoice, remaining } = await requireBalance(ctx, invoiceId, businessId);
  if (input.amount > remaining + 0.005) {
    throw new ServiceError(OVERPAID, 400, { remaining });
  }

  const { data, error } = await ctx.supabase
    .from("invoice_payments")
    .insert({
      invoice_id: invoiceId,
      business_id: invoice.business_id,
      amount: input.amount,
      paid_on: input.paid_on,
      payment_method: input.payment_method || invoice.payment_method,
      note: input.note || null,
    })
    .select()
    .single();
  if (error) throw fromDbError(error);
  return data as InvoicePayment;
}

export async function updatePayment(
  ctx: ServiceContext,
  invoiceId: string,
  paymentId: string,
  input: z.infer<typeof updatePaymentSchema>,
  businessId?: string
): Promise<InvoicePayment> {
  if (input.paid_on) assertReceived(input.paid_on);
  const balance = await requireBalance(ctx, invoiceId, businessId);
  const current = balance.payments.find((payment) => payment.id === paymentId);
  if (!current) throw new ServiceError("Paiement introuvable", 404);

  if (input.amount !== undefined) {
    const available = roundCents(balance.totalTTC - balance.paidTotal + Number(current.amount));
    if (input.amount > available + 0.005) {
      throw new ServiceError(OVERPAID, 400, { remaining: available });
    }
  }

  const { data, error } = await ctx.supabase
    .from("invoice_payments")
    .update({
      ...(input.amount !== undefined && { amount: input.amount }),
      ...(input.paid_on !== undefined && { paid_on: input.paid_on }),
      ...(input.note !== undefined && { note: input.note || null }),
      updated_at: new Date().toISOString(),
    })
    .eq("id", paymentId)
    .eq("invoice_id", invoiceId)
    .select()
    .single();
  if (error) throw fromDbError(error);
  return data as InvoicePayment;
}

export async function deletePayment(
  ctx: ServiceContext,
  invoiceId: string,
  paymentId: string,
  businessId?: string
) {
  await requireBalance(ctx, invoiceId, businessId);
  const { data, error } = await ctx.supabase
    .from("invoice_payments")
    .delete()
    .eq("id", paymentId)
    .eq("invoice_id", invoiceId)
    .select("id");
  if (error) throw fromDbError(error);
  if (!data.length) throw new ServiceError("Paiement introuvable", 404);
}
