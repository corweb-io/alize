import { readJson, withUser } from "@/lib/api-handler";
import { markDeclared, undoDeclaration } from "@/lib/services/cotisations";
import { declarationSchema, idSchema } from "@/lib/services/schemas";

type Params = { businessId: string; periodKey: string };

/** Records that the period's turnover was declared to the CPS. */
export const POST = withUser<Params>(async (ctx, { request, params }) => {
  const input = declarationSchema.parse(await readJson(request));
  return {
    reserve: await markDeclared(ctx, idSchema.parse(params.businessId), params.periodKey, input),
  };
});

export const DELETE = withUser<Params>(async (ctx, { params }) => ({
  reserve: await undoDeclaration(ctx, idSchema.parse(params.businessId), params.periodKey),
}));
