import { readJson, withUser } from "@/lib/api-handler";
import { createDocument } from "@/lib/services/documents";
import { createInvoiceSchema, idSchema } from "@/lib/services/schemas";

export const POST = withUser(async (ctx, { request }) => {
  const body = await readJson(request);
  const invoice = await createDocument(
    ctx,
    idSchema.parse(body.business_id),
    "invoice",
    createInvoiceSchema.parse(body)
  );
  return { invoice };
});
