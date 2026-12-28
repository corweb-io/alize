import {
  createMcpHandler,
  getOAuthProtectedResourceMetadataUrl,
  requireBearerAuth,
  validateOriginHeader,
} from "@modelcontextprotocol/server";
import { contextFromAuth, tokenVerifier } from "./auth";
import { createAlizeServer } from "./server";
import { mcpUrl, requestOrigin } from "./urls";

/** Browser origins allowed besides the app's own. Servers send no Origin. */
const ASSISTANT_HOSTS = [
  "claude.ai",
  "claude.com",
  "chatgpt.com",
  "chat.openai.com",
  "localhost",
  "127.0.0.1",
  "[::1]",
];

const mcp = createMcpHandler(
  ({ authInfo, requestInfo }) =>
    createAlizeServer(contextFromAuth(authInfo!), requestOrigin(requestInfo!)),
  { onerror: (error) => console.error("MCP error:", error.message) }
);

/** The MCP endpoint: checks the origin and the user's token, then serves. */
export async function handleMcpRequest(request: Request): Promise<Response> {
  const origin = requestOrigin(request);
  const allowedHosts = [new URL(origin).hostname, ...ASSISTANT_HOSTS];
  if (!validateOriginHeader(request.headers.get("origin"), allowedHosts).ok) {
    return Response.json({ error: "Origin not allowed" }, { status: 403 });
  }

  const authenticate = requireBearerAuth({
    verifier: tokenVerifier,
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl(origin)),
  });
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;

  return mcp.fetch(request, { authInfo: auth });
}
