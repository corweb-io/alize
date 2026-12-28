import { NextResponse } from "next/server";
import { requestOrigin } from "@/lib/mcp/urls";
import { createClient } from "@/lib/supabase/server";

/** Records the user's answer on the consent page and returns to the assistant. */
export async function POST(request: Request) {
  // Granting access must come from our own page, not from a form elsewhere.
  if (request.headers.get("origin") !== requestOrigin(request)) {
    return NextResponse.json({ error: "Origin not allowed" }, { status: 403 });
  }

  const form = await request.formData().catch(() => null);
  const authorizationId = form?.get("authorization_id");
  const decision = form?.get("decision");
  if (typeof authorizationId !== "string" || (decision !== "approve" && decision !== "deny")) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }

  const { oauth } = (await createClient()).auth;
  const options = { skipBrowserRedirect: true };
  const { data, error } =
    decision === "approve"
      ? await oauth.approveAuthorization(authorizationId, options)
      : await oauth.denyAuthorization(authorizationId, options);

  // Without a valid request, the consent page explains what to do. 303 turns
  // the form's POST into a GET.
  return new Response(null, {
    status: 303,
    headers: {
      Location:
        error || !data ? `${requestOrigin(request)}/oauth/consent` : data.redirect_url,
      "Cache-Control": "no-store",
    },
  });
}
