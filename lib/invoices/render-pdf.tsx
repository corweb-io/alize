import { renderToBuffer } from "@react-pdf/renderer";
import InvoicePDF from "@/components/invoices/invoice-pdf";
import type { ServiceContext } from "@/lib/services/context";
import { ServiceError, fromDbError } from "@/lib/services/errors";

const FILE_PREFIX: Record<string, string> = {
  quote: "devis",
  credit_note: "avoir",
  invoice: "facture",
};

/** PDF of an invoice, quote or credit note. */
export async function renderDocumentPdf(
  { supabase }: ServiceContext,
  id: string,
  businessId?: string
): Promise<{ filename: string; reference: string; content: Buffer }> {
  let query = supabase
    .from("invoices")
    .select(
      "*, clients(*), businesses(*), credited_invoice:credited_invoice_id(reference, invoice_date)"
    )
    .eq("id", id);
  if (businessId) query = query.eq("business_id", businessId);
  const { data: invoice, error } = await query.maybeSingle();
  if (error) throw fromDbError(error);
  if (!invoice) throw new ServiceError("Document introuvable", 404);

  const { data: items, error: itemsError } = await supabase
    .from("invoice_items")
    .select("*")
    .eq("invoice_id", id)
    .order("order_index");
  if (itemsError) throw fromDbError(itemsError);

  const totalHT = items.reduce((sum, item) => sum + parseFloat(item.total_ht || "0"), 0);
  const content = await renderToBuffer(
    <InvoicePDF
      invoice={{ ...invoice, items }}
      totalHT={totalHT}
      totalTTC={invoice.vat_applicable ? totalHT * 1.2 : totalHT}
    />
  );

  return {
    filename: `${FILE_PREFIX[invoice.document_type] ?? "facture"}-${invoice.reference}.pdf`,
    reference: invoice.reference,
    content,
  };
}
