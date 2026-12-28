import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { ServiceError } from "@/lib/services/errors";

/** Turns anything thrown by a service into a JSON response. */
export function errorResponse(error: unknown) {
  if (error instanceof ServiceError) {
    return NextResponse.json(
      { error: error.message, ...error.details },
      { status: error.status }
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: error.issues[0]?.message ?? "Données invalides" },
      { status: 400 }
    );
  }
  console.error("Unexpected API error:", error);
  return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
}
