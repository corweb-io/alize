import { NextResponse } from "next/server";
import { readJson, withUser } from "@/lib/api-handler";
import { createCreditNote } from "@/lib/services/documents";
import { creditNoteSchema, idSchema } from "@/lib/services/schemas";

export const POST = withUser<{ id: string }>(async (ctx, { request, params }) => {
  const input = creditNoteSchema.parse(await readJson(request));
  const creditNote = await createCreditNote(ctx, idSchema.parse(params.id), input);
  return NextResponse.json(creditNote, { status: 201 });
});
