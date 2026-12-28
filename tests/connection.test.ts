import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as metadata } from "@/app/.well-known/oauth-protected-resource/mcp/route";
import { DELETE, GET, POST } from "@/app/mcp/route";
import {
  MCP_URL,
  SUPABASE_URL,
  cleanUp,
  connectApp,
  createUser,
  must,
  openAssistant,
  refresh,
  registerApp,
  type TestUser,
  type Tokens,
} from "./helpers";

let user: TestUser;
let app: string;
let tokens: Tokens;

beforeAll(async () => {
  user = await createUser();
  app = await registerApp();
  tokens = await connectApp(user, app);
});
afterAll(cleanUp);

const post = (headers: Record<string, string> = {}, body: object = { jsonrpc: "2.0", id: 1, method: "tools/list" }) =>
  POST(
    new Request(MCP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        ...headers,
      },
      body: JSON.stringify(body),
    })
  );
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

describe("discovery", () => {
  it("points signed-out assistants to the metadata", async () => {
    const response = await post();
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(
      'resource_metadata="http://127.0.0.1:3000/.well-known/oauth-protected-resource/mcp"'
    );
  });

  it("names the resource as the user typed it, and Supabase as the sign-in server", async () => {
    const response = await metadata(
      new Request("http://localhost:3000/.well-known/oauth-protected-resource/mcp", {
        headers: { "x-forwarded-host": "alize.example.test", "x-forwarded-proto": "https" },
      })
    );
    expect(await response.json()).toMatchObject({
      resource: "https://alize.example.test/mcp",
      authorization_servers: [`${SUPABASE_URL}/auth/v1`],
    });
  });

  it("finds a sign-in server that lets apps register, with PKCE", async () => {
    const server = await fetch(`${SUPABASE_URL}/auth/v1/.well-known/oauth-authorization-server`);
    expect(await server.json()).toMatchObject({
      registration_endpoint: expect.any(String),
      code_challenge_methods_supported: expect.arrayContaining(["S256"]),
    });
  });
});

describe("MCP clients", () => {
  it.each(["legacy", "auto"] as const)("serves a %s client", async (mode) => {
    const assistant = await openAssistant(tokens.access_token, mode);
    const { tools } = await assistant.client.listTools();
    expect(tools.length).toBeGreaterThan(35);
    expect(await assistant.call("list_businesses")).toMatchObject({ businesses: [] });
    expect(assistant.client.getInstructions()).toContain("list_businesses");
  });

  it("has no session to open or close", async () => {
    const init = { headers: { ...bearer(tokens.access_token), Accept: "text/event-stream" } };
    expect((await GET(new Request(MCP_URL, init))).status).toBe(405);
    expect((await DELETE(new Request(MCP_URL, { ...init, method: "DELETE" }))).status).toBe(405);
  });
});

describe("tools", () => {
  it("are described and annotated as the directories require", async () => {
    const { tools } = await (await openAssistant(tokens.access_token)).client.listTools();
    for (const tool of tools) {
      expect(tool.name, tool.name).toMatch(/^[a-z_]{1,64}$/);
      expect(tool.title, tool.name).toBeTruthy();
      expect(tool.description, tool.name).toBeTruthy();
      expect(tool.annotations, tool.name).toMatchObject({
        readOnlyHint: expect.any(Boolean),
        destructiveHint: expect.any(Boolean),
        openWorldHint: false,
      });
      // They say what a tool does; Claude's directory refuses orders to the model.
      expect(JSON.stringify([tool.description, tool.inputSchema]), tool.name).not.toMatch(
        /\p{L}{2,}ez\b(?<!\b(?:assez|chez))/iu
      );
      const reads = /^(list|get)_/.test(tool.name);
      expect(tool.annotations!.readOnlyHint, tool.name).toBe(reads);
      if (/^(delete|update|cancel|undo)_|_unpaid$/.test(tool.name)) {
        expect(tool.annotations!.destructiveHint, tool.name).toBe(true);
      }
      const global = ["list_businesses", "create_business", "get_subscription"];
      expect((tool.inputSchema.required ?? []).includes("business_id"), tool.name).toBe(
        !global.includes(tool.name)
      );
    }
  });
});

describe("tokens", () => {
  it("refuses garbage and tampered tokens", async () => {
    expect((await post(bearer("nope"))).status).toBe(401);
    const [header, payload, signature] = tokens.access_token.split(".");
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
    const forged = Buffer.from(JSON.stringify({ ...claims, email: "x@example.test" })).toString("base64url");
    expect((await post(bearer(`${header}.${forged}.${signature}`))).status).toBe(401);
  });

  it("refuses the app's own browser session", async () => {
    const { session } = must(await user.session.auth.getSession());
    const response = await post(bearer(session!.access_token));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("invalid_token");
  });

  it("refuses the public key", async () => {
    expect((await post(bearer(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!))).status).toBe(401);
  });

  it("refuses an expired token", async () => {
    // Signed with the local stack's default secret, to choose the expiry.
    const secret = "super-secret-jwt-token-with-at-least-32-characters-long";
    const claims = JSON.parse(
      Buffer.from(tokens.access_token.split(".")[1], "base64url").toString()
    );
    const sign = (exp: number) => {
      const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
      const content = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ ...claims, exp })}`;
      return `${content}.${createHmac("sha256", secret).update(content).digest("base64url")}`;
    };
    const now = Math.floor(Date.now() / 1000);
    expect((await post(bearer(sign(now + 60)))).status, "control").toBe(200);
    expect((await post(bearer(sign(now - 60)))).status).toBe(401);
  });

  it("can't change the account's sign-in details", async () => {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      method: "PUT",
      headers: {
        ...bearer(tokens.access_token),
        apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password: "another-password" }),
    });
    expect(response.status).toBe(403);
  });

  it("stop working as soon as the user disconnects the assistant", async () => {
    const other = await registerApp();
    const connected = await connectApp(user, other);
    const renewed = await refresh(other, connected.refresh_token);
    expect((await post(bearer(renewed.access_token))).status).toBe(200);

    must(await user.session.auth.oauth.revokeGrant({ clientId: other }));
    expect((await post(bearer(renewed.access_token))).status).toBe(401);
    await expect(refresh(other, renewed.refresh_token)).rejects.toThrow();
    // Other assistants stay connected.
    expect((await post(bearer(tokens.access_token))).status).toBe(200);
  });
});

describe("browser origins", () => {
  it.each(["https://claude.ai", "https://chatgpt.com", "http://127.0.0.1:3000"])(
    "accepts %s",
    async (origin) => {
      const response = await post({ ...bearer(tokens.access_token), Origin: origin });
      expect(response.status).toBe(200);
    }
  );

  it.each(["https://evil.test", "https://claude.ai.evil.test", "null"])(
    "refuses %s",
    async (origin) => {
      const response = await post({ ...bearer(tokens.access_token), Origin: origin });
      expect(response.status).toBe(403);
    }
  );
});
