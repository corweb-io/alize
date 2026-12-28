import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-errors";
import type { ServiceContext } from "@/lib/services/context";
import { createClient } from "@/lib/supabase/server";

/**
 * Wraps a route handler for the signed-in user of the app: checks the session,
 * hands over a RLS-scoped context, and maps service errors to responses.
 * A returned plain object is sent as JSON.
 */
export function withUser<P = Record<string, never>>(
  handler: (
    ctx: ServiceContext,
    args: { request: Request; params: P }
  ) => Promise<Response | object>
) {
  return async (request: Request, { params }: { params: Promise<P> }) => {
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      const result = await handler(
        { supabase, userId: user.id, email: user.email },
        { request, params: await params }
      );
      return result instanceof Response ? result : NextResponse.json(result);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

/** Request body as JSON; an empty or malformed body is treated as empty. */
export async function readJson(request: Request): Promise<Record<string, unknown>> {
  const body = await request.json().catch(() => null);
  return body && typeof body === "object" ? body : {};
}
