import { z } from "zod";
import {
  addPayment,
  deletePayment,
  getDocument,
  markInvoicePaid,
  markInvoiceSent,
  markInvoiceUnpaid,
  updatePayment,
} from "@/lib/services/documents";
import { idSchema, paymentSchema, updatePaymentSchema } from "@/lib/services/schemas";
import { businessId, type ToolContext } from "../tool";
import { invoiceId, presentDocument } from "./documents";

const target = { business_id: businessId, invoice_id: invoiceId };
const paymentId = idSchema.describe("Identifiant (id) du paiement, donné par get_invoice");

export function registerPaymentTools({ ctx, origin, define }: ToolContext) {
  /** The invoice after the change, without the parts that can't have moved. */
  const show = async (id: string, business: string) => {
    const { reference, status, status_label, currency, total_ttc, url, ...invoice } =
      presentDocument(await getDocument(ctx, id, ["invoice"], business), origin);
    return {
      id,
      reference,
      status,
      status_label,
      currency,
      total_ttc,
      paid: invoice.paid,
      remaining: invoice.remaining,
      payments: invoice.payments,
      url,
    };
  };

  define({
    name: "mark_invoice_sent",
    title: "Marquer une facture comme envoyée",
    description:
      "Passe un brouillon au statut « envoyée ». Alizé n'envoie pas d'email : l'utilisateur doit avoir transmis la facture lui-même.",
    effect: "add",
    input: z.object(target),
    run: async ({ business_id, invoice_id }) => {
      await markInvoiceSent(ctx, invoice_id, business_id);
      return show(invoice_id, business_id);
    },
  });

  define({
    name: "mark_invoice_paid",
    title: "Marquer une facture comme payée",
    description:
      "Enregistre le reste à payer comme un paiement unique. paid_on est la date d'encaissement réelle, qui détermine le trimestre CPS. Un paiement partiel s'enregistre avec add_payment.",
    effect: "add",
    input: z.object({ ...target, paid_on: paymentSchema.shape.paid_on }),
    run: async ({ business_id, invoice_id, paid_on }) => {
      await markInvoicePaid(ctx, invoice_id, paid_on, business_id);
      return show(invoice_id, business_id);
    },
  });

  define({
    name: "mark_invoice_unpaid",
    title: "Marquer une facture comme non payée",
    description:
      "Supprime TOUS les paiements d'une facture payée et la remet au statut « envoyée » ou « en retard ». Le chiffre d'affaires et les cotisations sont recalculés.",
    effect: "change",
    input: z.object(target),
    run: async ({ business_id, invoice_id }) => {
      await markInvoiceUnpaid(ctx, invoice_id, business_id);
      return show(invoice_id, business_id);
    },
  });

  define({
    name: "add_payment",
    title: "Ajouter un paiement",
    description:
      "Enregistre un paiement reçu, total ou partiel, sur une facture. Le montant ne peut pas dépasser le reste à payer, ni la date être dans le futur.",
    effect: "add",
    input: paymentSchema.extend(target),
    run: async ({ business_id, invoice_id, ...input }) => {
      await addPayment(ctx, invoice_id, input, business_id);
      return show(invoice_id, business_id);
    },
  });

  define({
    name: "update_payment",
    title: "Modifier un paiement",
    description: "Corrige le montant, la date ou la note d'un paiement enregistré.",
    effect: "change",
    input: updatePaymentSchema.extend({ ...target, payment_id: paymentId }),
    run: async ({ business_id, invoice_id, payment_id, ...input }) => {
      await updatePayment(ctx, invoice_id, payment_id, input, business_id);
      return show(invoice_id, business_id);
    },
  });

  define({
    name: "delete_payment",
    title: "Supprimer un paiement",
    description:
      "Supprime un paiement enregistré. Le statut de la facture, le chiffre d'affaires et les cotisations sont recalculés.",
    effect: "change",
    input: z.object({ ...target, payment_id: paymentId }),
    run: async ({ business_id, invoice_id, payment_id }) => {
      await deletePayment(ctx, invoice_id, payment_id, business_id);
      return show(invoice_id, business_id);
    },
  });
}
