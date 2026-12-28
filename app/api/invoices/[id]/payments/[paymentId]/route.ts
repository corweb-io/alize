import { readJson, withUser } from "@/lib/api-handler";
import { deletePayment, updatePayment } from "@/lib/services/documents";
import { idSchema, updatePaymentSchema } from "@/lib/services/schemas";

type Params = { id: string; paymentId: string };

export const PATCH = withUser<Params>(async (ctx, { request, params }) => {
  const input = updatePaymentSchema.parse(await readJson(request));
  const payment = await updatePayment(
    ctx,
    idSchema.parse(params.id),
    idSchema.parse(params.paymentId),
    input
  );
  return { payment };
});

export const DELETE = withUser<Params>(async (ctx, { params }) => {
  await deletePayment(ctx, idSchema.parse(params.id), idSchema.parse(params.paymentId));
  return { success: true };
});
