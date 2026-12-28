import { withUser } from "@/lib/api-handler";
import { renderDocumentPdf } from "@/lib/invoices/render-pdf";
import { idSchema } from "@/lib/services/schemas";

export const GET = withUser<{ id: string }>(async (ctx, { params }) => {
  const { filename, content } = await renderDocumentPdf(ctx, idSchema.parse(params.id));
  return new Response(new Uint8Array(content), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
});
