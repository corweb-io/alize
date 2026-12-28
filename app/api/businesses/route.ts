import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api-handler";
import { createBusiness } from "@/lib/services/businesses";
import { createBusinessSchema } from "@/lib/services/schemas";

export const POST = withUser(async (ctx, { request }) => {
  const input = createBusinessSchema.parse(await readJson(request));
  return NextResponse.json(await createBusiness(ctx, input), { status: 201 });
});
