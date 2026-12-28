import { readJson, withUser } from "@/lib/api-handler";
import { saveObligation } from "@/lib/services/cotisations";
import {
  idSchema,
  obligationSchema,
  obligationTypeSchema,
} from "@/lib/services/schemas";

type Params = { businessId: string; type: string };

/** This year's CFAE or TED: amounts, payment date and notes. */
export const PATCH = withUser<Params>(async (ctx, { request, params }) => ({
  obligation: await saveObligation(
    ctx,
    idSchema.parse(params.businessId),
    obligationTypeSchema.parse(params.type),
    obligationSchema.parse(await readJson(request))
  ),
}));
