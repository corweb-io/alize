import { withUser } from "@/lib/api-handler";
import { duplicateInvoice } from "@/lib/services/documents";
import { idSchema } from "@/lib/services/schemas";

export const POST = withUser<{ id: string }>((ctx, { params }) =>
  duplicateInvoice(ctx, idSchema.parse(params.id))
);
