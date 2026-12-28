import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { POST } from "@/app/mcp/route";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
export const MCP_URL = "http://127.0.0.1:3000/mcp";
export const REDIRECT_URI = "https://claude.ai/api/mcp/auth_callback";

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** Bypasses RLS: for fixtures and for checking what was really stored. */
export const admin = createClient(
  SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  noSession
);

export interface TestUser {
  id: string;
  email: string;
  /** Signed-in session, like the browser's. */
  session: SupabaseClient;
}

const cleanups: (() => Promise<unknown>)[] = [];

/** Deletes everything the file created. Call from afterAll. */
export async function cleanUp() {
  for (const cleanup of cleanups.reverse()) await cleanup();
}

/** The data of a Supabase response, or an exception. */
export function must<R extends { data: unknown; error: { message: string } | null }>({
  data,
  error,
}: R) {
  if (error) throw new Error(error.message);
  return data as NonNullable<Extract<R, { error: null }>["data"]>;
}

/** One-time code, as on the sign-in page, without the email. */
export async function signInCode(email: string): Promise<string> {
  const { properties } = must(await admin.auth.admin.generateLink({ type: "magiclink", email }));
  return properties.email_otp;
}

async function signIn(session: SupabaseClient, email: string) {
  const token = await signInCode(email);
  must(await session.auth.verifyOtp({ email, token, type: "email" }));
}

export async function createUser(): Promise<TestUser> {
  const email = `mcp-test-${randomUUID()}@example.test`;
  const { user } = must(await admin.auth.admin.createUser({ email, email_confirm: true }));
  const id = user.id;
  cleanups.push(async () => {
    await admin.from("businesses").delete().eq("created_by", id);
    must(await admin.auth.admin.deleteUser(id));
  });
  const session = createClient(SUPABASE_URL, ANON_KEY, noSession);
  await signIn(session, email);
  must(await admin.from("profiles").upsert({ id, email }).select());
  return { id, email, session };
}

export async function addMember(businessId: string, user: TestUser, role: string) {
  must(
    await admin
      .from("business_members")
      .insert({ business_id: businessId, user_id: user.id, role })
      .select()
  );
}

// --- OAuth, as an assistant does it ----------------------------------------

export async function registerApp(redirectUri = REDIRECT_URI): Promise<string> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/oauth/clients/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Assistant de test",
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
  });
  const { client_id: clientId } = await response.json();
  if (!clientId) throw new Error(`Registration failed (${response.status})`);
  cleanups.push(() => admin.auth.admin.oauth.deleteClient(clientId));
  return clientId;
}

/** Starts a sign-in; returns the consent page URL and the PKCE verifier. */
export async function authorize(clientId: string, redirectUri = REDIRECT_URI) {
  const verifier = randomBytes(32).toString("base64url");
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    state: "state-123",
    scope: "email",
    resource: MCP_URL,
  });
  const response = await fetch(`${SUPABASE_URL}/auth/v1/oauth/authorize?${query}`, {
    redirect: "manual",
  });
  const consentUrl = new URL(response.headers.get("location")!);
  return { consentUrl, verifier, id: consentUrl.searchParams.get("authorization_id")! };
}

export interface Tokens {
  access_token: string;
  refresh_token: string;
}

async function requestToken(params: Record<string, string>): Promise<Tokens> {
  const response = await fetch(`${SUPABASE_URL}/auth/v1/oauth/token`, {
    method: "POST",
    body: new URLSearchParams(params),
  });
  const tokens = await response.json();
  if (!response.ok) throw new Error(`Token request failed: ${JSON.stringify(tokens)}`);
  return tokens;
}

export function exchangeCode(
  clientId: string,
  returnUrl: string,
  verifier: string,
  redirectUri = REDIRECT_URI
) {
  return requestToken({
    grant_type: "authorization_code",
    code: new URL(returnUrl).searchParams.get("code")!,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: verifier,
  });
}

export function refresh(clientId: string, refreshToken: string) {
  return requestToken({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: clientId,
  });
}

/** Whole sign-in, with the user approving the app. */
export async function connectApp(user: TestUser, clientId: string): Promise<Tokens> {
  const { id, verifier } = await authorize(clientId);
  const details = must(await user.session.auth.oauth.getAuthorizationDetails(id));
  // An app the user already approved is sent back at once.
  const { redirect_url } = details.client
    ? must(await user.session.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true }))
    : details;
  return exchangeCode(clientId, redirect_url!, verifier);
}

// --- MCP client ------------------------------------------------------------

export type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Assistant {
  client: Client;
  /** Calls a tool and returns its JSON; throws ToolError when it's refused. */
  call: (name: string, args?: Json) => Promise<Json>;
}

export class ToolError extends Error {
  constructor(readonly body: Json) {
    super(body.error);
  }
}

/** Real MCP client talking to the route handler. */
export async function openAssistant(
  token: string,
  mode: "legacy" | "auto" = "legacy",
  fetchMcp: typeof fetch = (url, init) => POST(new Request(url, init))
): Promise<Assistant> {
  const client = new Client(
    { name: "test", version: "1.0.0" },
    { versionNegotiation: { mode } }
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL(MCP_URL), {
      fetch: fetchMcp as never,
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    })
  );
  return {
    client,
    async call(name, args = {}) {
      const result = await client.callTool({ name, arguments: args });
      const [first] = result.content as { type: string; text: string }[];
      if (result.isError) {
        let body: Json;
        try {
          body = JSON.parse(first.text);
        } catch {
          body = { error: first.text };
        }
        throw new ToolError(body);
      }
      return JSON.parse(first.text);
    },
  };
}

export async function connectUser(user: TestUser): Promise<Assistant> {
  return openAssistant((await connectApp(user, await registerApp())).access_token);
}

export const MICRO_BUSINESS = {
  company_name: "Atelier Test",
  legal_form: "ei_micro",
  activity_type: "prestations_bnc",
  activity_start_date: "2025-01-01",
  declaration_frequency: "quarterly",
};

export const ITEM = { description: "Conseil", unit_price_ht: 100, quantity: 2 };
