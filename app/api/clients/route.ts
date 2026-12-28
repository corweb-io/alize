import { readJson, withUser } from "@/lib/api-handler";
import { createClientRecord } from "@/lib/services/clients";
import { createClientSchema, idSchema } from "@/lib/services/schemas";

export const POST = withUser(async (ctx, { request }) => {
  const body = await readJson(request);
  const client = await createClientRecord(
    ctx,
    idSchema.parse(body.business_id),
    createClientSchema.parse(body)
  );
  return { client };
});
