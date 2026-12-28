import { readJson, withUser } from "@/lib/api-handler";
import { saveReserve } from "@/lib/services/cotisations";
import { idSchema, reserveSchema } from "@/lib/services/schemas";

type Params = { businessId: string; periodKey: string };

/** Amounts set aside for and paid to the CPS for a declaration period. */
export const PATCH = withUser<Params>(async (ctx, { request, params }) => {
  const input = reserveSchema.parse(await readJson(request));
  return {
    reserve: await saveReserve(ctx, idSchema.parse(params.businessId), params.periodKey, input),
  };
});
