import { readJson, withUser } from "@/lib/api-handler";
import { updateBusiness } from "@/lib/services/businesses";
import { idSchema, updateBusinessSchema } from "@/lib/services/schemas";

/** Updates the given fields of the company, banking, legal or fiscal sections. */
export const PATCH = withUser<{ businessId: string }>(async (ctx, { request, params }) => {
  const input = updateBusinessSchema.parse(await readJson(request));
  const business = await updateBusiness(ctx, idSchema.parse(params.businessId), input);
  return { business };
});
