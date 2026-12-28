/**
 * Public origin of the app, as the client reached it. The MCP `resource` must
 * equal the address the user typed, so it follows the request rather than a
 * setting.
 */
export function originFromHeaders(headers: Headers, fallback?: URL): string {
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? fallback?.host;
  const proto =
    headers.get("x-forwarded-proto")?.split(",")[0] ??
    fallback?.protocol.slice(0, -1) ??
    "https";
  return new URL(`${proto}://${host}`).origin;
}

export function requestOrigin(request: Request): string {
  return originFromHeaders(request.headers, new URL(request.url));
}

export function mcpUrl(origin: string): URL {
  return new URL("/mcp", origin);
}

/** Supabase Auth, which signs users in and issues the assistants' tokens. */
export function authorizationServerUrl(): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, "")}/auth/v1`;
}
