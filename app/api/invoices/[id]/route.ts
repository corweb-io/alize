import { readJson, withUser } from "@/lib/api-handler";
import { deleteDocument, updateDocument } from "@/lib/services/documents";
import { idSchema, updateInvoiceSchema } from "@/lib/services/schemas";

type Params = { id: string };

/** Edits an invoice or a quote. */
export const PATCH = withUser<Params>(async (ctx, { request, params }) => {
  const input = updateInvoiceSchema.parse(await readJson(request));
  await updateDocument(ctx, idSchema.parse(params.id), input);
  return { success: true };
});

/** Deletes an invoice or a quote. */
export const DELETE = withUser<Params>(async (ctx, { params }) => {
  await deleteDocument(ctx, idSchema.parse(params.id));
  return { success: true };
});
