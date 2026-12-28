import { withUser } from "@/lib/api-handler";
import { convertQuote } from "@/lib/services/documents";
import { idSchema } from "@/lib/services/schemas";

export const POST = withUser<{ id: string }>(async (ctx, { params }) => {
  const id = idSchema.parse(params.id);
  return { ...(await convertQuote(ctx, id)), quoteId: id };
});
