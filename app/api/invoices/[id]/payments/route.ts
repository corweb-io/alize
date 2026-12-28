import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api-handler";
import { addPayment } from "@/lib/services/documents";
import { idSchema, paymentSchema } from "@/lib/services/schemas";

export const POST = withUser<{ id: string }>(async (ctx, { request, params }) => {
  const input = paymentSchema.parse(await readJson(request));
  const payment = await addPayment(ctx, idSchema.parse(params.id), input);
  return NextResponse.json({ payment }, { status: 201 });
});
