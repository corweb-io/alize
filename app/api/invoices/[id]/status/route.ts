import { readJson, withUser } from "@/lib/api-handler";
import {
  markInvoicePaid,
  markInvoiceSent,
  markInvoiceUnpaid,
} from "@/lib/services/documents";
import { ServiceError } from "@/lib/services/errors";
import { idSchema, isoDateSchema } from "@/lib/services/schemas";

export const PATCH = withUser<{ id: string }>(async (ctx, { request, params }) => {
  const id = idSchema.parse(params.id);
  const { status, paid_at } = await readJson(request);

  switch (status) {
    case "sent":
      return markInvoiceSent(ctx, id);
    case "unpaid":
      return markInvoiceUnpaid(ctx, id);
    case "paid": {
      const paidOn = isoDateSchema.safeParse(paid_at);
      if (!paidOn.success) throw new ServiceError("Indiquez la date d'encaissement");
      return markInvoicePaid(ctx, id, paidOn.data);
    }
    default:
      throw new ServiceError("Statut invalide");
  }
});
