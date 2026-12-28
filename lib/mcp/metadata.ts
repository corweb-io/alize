import { NextResponse } from "next/server";
import { authorizationServerUrl, mcpUrl, requestOrigin } from "./urls";

/**
 * Protected resource metadata (RFC 9728): tells an assistant where to sign the
 * user in. Public, and readable from browser-based clients.
 */
export function protectedResourceMetadata(request: Request) {
  return NextResponse.json(
    {
      resource: mcpUrl(requestOrigin(request)).href,
      resource_name: "Alizé",
      authorization_servers: [authorizationServerUrl()],
      scopes_supported: ["email"],
      bearer_methods_supported: ["header"],
    },
    { headers: { "Access-Control-Allow-Origin": "*" } }
  );
}
