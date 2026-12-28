import { readJson, withUser } from "@/lib/api-handler";
import { deleteClientRecord, updateClientRecord } from "@/lib/services/clients";
import { idSchema, updateClientSchema } from "@/lib/services/schemas";

type Params = { id: string };

export const PATCH = withUser<Params>(async (ctx, { request, params }) => {
  const input = updateClientSchema.parse(await readJson(request));
  return { client: await updateClientRecord(ctx, idSchema.parse(params.id), input) };
});

export const DELETE = withUser<Params>(async (ctx, { params }) => {
  await deleteClientRecord(ctx, idSchema.parse(params.id));
  return { success: true };
});
