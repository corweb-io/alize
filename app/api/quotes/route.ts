import { readJson, withUser } from "@/lib/api-handler";
import { createDocument } from "@/lib/services/documents";
import { createQuoteSchema, idSchema } from "@/lib/services/schemas";

export const POST = withUser(async (ctx, { request }) => {
  const body = await readJson(request);
  const quote = await createDocument(
    ctx,
    idSchema.parse(body.business_id),
    "quote",
    createQuoteSchema.parse(body)
  );
  return { quote };
});
