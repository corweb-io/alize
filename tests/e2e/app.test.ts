import { spawn, type ChildProcess } from "node:child_process";
import { createServerClient } from "@supabase/ssr";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  ITEM,
  MICRO_BUSINESS,
  REDIRECT_URI,
  addMember,
  authorize,
  cleanUp,
  createUser,
  exchangeCode,
  must,
  openAssistant,
  registerApp,
  signInCode,
  type Assistant,
  type Json,
} from "../helpers";

// The local auth server sends users to this address (site_url).
const APP = "http://127.0.0.1:3000";
let server: ChildProcess;

/** A signed-in browser: keeps the session cookies the app relies on. */
class Browser {
  private cookies = new Map<string, string>();

  async signIn(email: string) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll: () => [...this.cookies].map(([name, value]) => ({ name, value })),
          setAll: (cookies) => cookies.forEach((c) => this.cookies.set(c.name, c.value)),
        },
      }
    );
    must(await supabase.auth.verifyOtp({ email, token: await signInCode(email), type: "email" }));
  }

  fetch(path: string, init: RequestInit = {}) {
    return fetch(new URL(path, APP), {
      redirect: "manual",
      ...init,
      headers: {
        ...init.headers,
        Cookie: [...this.cookies].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; "),
      },
    });
  }

  send(path: string, method: string, body?: object) {
    return this.fetch(path, {
      method,
      headers: { "Content-Type": "application/json" },
      ...(body && { body: JSON.stringify(body) }),
    });
  }

  decide(authorizationId: string, decision: string, origin = APP) {
    return this.fetch("/oauth/consent/decision", {
      method: "POST",
      headers: { Origin: origin },
      body: new URLSearchParams({ authorization_id: authorizationId, decision }),
    });
  }
}

let owner: Browser;
let accountant: Browser;
let clientId: string;
let assistant: Assistant;
let business_id: string;

beforeAll(async () => {
  if (await fetch(APP).catch(() => null)) {
    throw new Error("Port 3000 is taken: stop the app running there, the test starts its own.");
  }
  server = spawn("node_modules/.bin/next", ["start", "-H", "127.0.0.1", "-p", "3000"], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, OPENAI_APPS_CHALLENGE: "test-challenge" },
  });
  await vi.waitFor(() => fetch(APP), { timeout: 30_000, interval: 250 });

  const user = await createUser();
  owner = new Browser();
  await owner.signIn(user.email);
  clientId = await registerApp();

  const colleague = await createUser();
  accountant = new Browser();
  await accountant.signIn(colleague.email);
  const created = await owner.send("/api/businesses", "POST", {
    company_name: MICRO_BUSINESS.company_name,
    fiscal: { ...MICRO_BUSINESS },
  });
  business_id = (await created.json()).id;
  await addMember(business_id, colleague, "accountant");
}, 120_000);

afterAll(async () => {
  server?.kill();
  await cleanUp();
});

describe("connecting an assistant", () => {
  it("is discovered from the address alone", async () => {
    const response = await fetch(`${APP}/mcp`, { method: "POST", redirect: "manual" });
    expect(response.status).toBe(401);
    const url = response.headers.get("www-authenticate")!.match(/resource_metadata="([^"]+)"/)![1];
    expect(url).toBe(`${APP}/.well-known/oauth-protected-resource/mcp`);
    for (const address of [url, `${APP}/.well-known/oauth-protected-resource`]) {
      const metadata = await fetch(address, { redirect: "manual" });
      expect(metadata.status).toBe(200);
      expect(await metadata.json()).toMatchObject({ resource: `${APP}/mcp` });
    }
  });

  it("goes through sign-in, then back to the request", async () => {
    const { consentUrl } = await authorize(clientId);
    expect(consentUrl.origin + consentUrl.pathname).toBe(`${APP}/oauth/consent`);
    const response = await fetch(consentUrl, { redirect: "manual" });
    const login = new URL(response.headers.get("location")!, APP);
    expect(login.pathname).toBe("/login");
    expect(login.searchParams.get("next")).toBe(consentUrl.pathname + consentUrl.search);
  });

  it("asks for consent in French, on a page that can't be framed", async () => {
    const { id, verifier } = await authorize(clientId);
    const page = await owner.fetch(`/oauth/consent?authorization_id=${id}`);
    const html = await page.text();
    expect(html).toContain("Connecter Claude à Alizé");
    expect(html).toContain("Autoriser");
    expect(html).not.toContain("ne reconnaît pas");
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(page.headers.get("x-frame-options")).toBe("DENY");

    // Another site can't answer in the user's place.
    expect((await owner.decide(id, "approve", "https://evil.test")).status).toBe(403);

    const approved = await owner.decide(id, "approve");
    expect(approved.status).toBe(303);
    const returnUrl = approved.headers.get("location")!;
    expect(returnUrl.startsWith(`${REDIRECT_URI}?`)).toBe(true);
    expect(new URL(returnUrl).searchParams.get("state")).toBe("state-123");

    const tokens = await exchangeCode(clientId, returnUrl, verifier);
    assistant = await openAssistant(tokens.access_token, "auto", fetch);
    expect((await assistant.call("list_businesses")).businesses).toHaveLength(1);
  });

  it("warns about an app Alizé doesn't know", async () => {
    const redirectUri = "https://evil.test/callback";
    const { id } = await authorize(await registerApp(redirectUri), redirectUri);
    const html = await (await owner.fetch(`/oauth/consent?authorization_id=${id}`)).text();
    expect(html).toContain("ne reconnaît pas");
    expect(html).toContain("evil.test");
  });

  it("can be refused", async () => {
    const { id } = await authorize(await registerApp());
    await owner.fetch(`/oauth/consent?authorization_id=${id}`);
    const refused = await owner.decide(id, "deny");
    expect(refused.status).toBe(303);
    const returnUrl = new URL(refused.headers.get("location")!);
    expect(returnUrl.searchParams.get("error")).toBe("access_denied");
    expect(returnUrl.searchParams.has("code")).toBe(false);
  });

  it("explains an expired request", async () => {
    for (const path of ["/oauth/consent", "/oauth/consent?authorization_id=unknown"]) {
      expect(await (await owner.fetch(path)).text()).toContain("Demande expirée");
    }
  });
});

describe("what the directories check", () => {
  it.each(["/aide/connecteur", "/support", "/confidentialite", "/conditions"])(
    "%s is readable without an account",
    async (path) => {
      const response = await fetch(APP + path, { redirect: "manual" });
      expect(response.status).toBe(200);
      expect(await response.text()).toContain("mathis.lefranc@corweb.io");
    }
  );

  it("still asks to sign in elsewhere", async () => {
    for (const path of ["/account/assistants", "/support/autre"]) {
      const response = await fetch(APP + path, { redirect: "manual" });
      expect(new URL(response.headers.get("location")!, APP).pathname).toBe("/login");
    }
  });

  it("proves the domain to OpenAI with the exact token", async () => {
    const response = await fetch(`${APP}/.well-known/openai-apps-challenge`, { redirect: "manual" });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("test-challenge");
  });
});

describe("the app and the assistant", () => {
  let client: Json;
  let invoice: Json;

  it("work on the same data, with the same rules", async () => {
    client = await assistant.call("create_client", { business_id, name: "Client partagé" });
    const created = await owner.send("/api/invoices", "POST", {
      business_id,
      client_id: client.id,
      // As the form sends it.
      client_reference: "",
      invoice_date: "2026-06-01",
      due_date: "2026-07-01",
      payment_method: "Virement",
      currency: "EUR",
      vat_applicable: false,
      vat_article: "",
      service_period: "",
      notes: "",
      items: [{ ...ITEM, additional_info: "", unit: "unit", total_ht: 200, order_index: 0 }],
    });
    expect(created.status).toBe(200);
    invoice = (await created.json()).invoice;
    expect(
      await assistant.call("get_invoice", { business_id, invoice_id: invoice.id })
    ).toMatchObject({ total_ht: 200, client_reference: client.reference });

    const edited = await owner.send(`/api/invoices/${invoice.id}`, "PATCH", {
      reference: invoice.reference,
      notes: "Depuis l'app",
      items: [{ ...ITEM, quantity: 3 }],
    });
    expect(edited.status).toBe(200);
    expect(
      await assistant.call("get_invoice", { business_id, invoice_id: invoice.id })
    ).toMatchObject({ total_ht: 300, notes: "Depuis l'app" });

    await assistant.call("cancel_invoice", { business_id, invoice_id: invoice.id });
    const refused = await owner.send(`/api/invoices/${invoice.id}`, "PATCH", { notes: "x" });
    expect(refused.status).toBe(409);
    expect((await refused.json()).error).toContain("annulée");
  });

  it("show the assistant's changes on every page", async () => {
    const quote = await assistant.call("create_quote", {
      business_id,
      client_id: client.id,
      items: [ITEM],
    });
    const pages = [
      "dashboard",
      "clients",
      `clients/${client.id}`,
      "invoices",
      `invoices/${invoice.id}`,
      "quotes",
      `quotes/${quote.id}`,
      "cotisations",
      "settings",
    ];
    for (const page of pages) {
      const response = await owner.fetch(`/b/${business_id}/${page}`);
      expect(response.status, page).toBe(200);
      const html = await response.text();
      if (page.includes(client.id)) expect(html).toContain("Client partagé");
    }
    expect((await owner.fetch("/account/billing")).status).toBe(200);
  });

  it("give the PDF to its owner, after sign-in if needed", async () => {
    const { download_url } = await assistant.call("get_document_pdf", {
      business_id,
      document_id: invoice.id,
    });
    const file = await owner.fetch(download_url);
    expect(file.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await file.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");

    const signedOut = await fetch(download_url, { redirect: "manual" });
    expect(new URL(signedOut.headers.get("location")!, APP).searchParams.get("next")).toBe(
      `/api/invoices/${invoice.id}/pdf`
    );
  });

  it("save settings and cotisations from the app", async () => {
    const send = async (path: string, method: string, body?: object) => {
      const response = await owner.send(`/api/businesses/${business_id}${path}`, method, body);
      expect(response.status, `${method} ${path}`).toBe(200);
      return response.json();
    };
    await send("", "PATCH", { banking: { bank_name: "Banque", IBAN: "", BIC: "", RIB: "" } });
    const { period } = await assistant.call("get_cotisations", { business_id });
    const path = `/cotisations/${period.period_key}`;
    await send(path, "PATCH", { amount_set_aside: 10, amount_paid: 5, notes: "" });
    await send(`${path}/declaration`, "POST", { declared_turnover: null });
    expect((await assistant.call("get_cotisations", { business_id })).declaration.status).toBe(
      "declared"
    );
    await send(`${path}/declaration`, "DELETE");
    await send("/obligations/ted", "PATCH", { amount_due: 100, amount_paid: 0, paid_at: "", notes: "" });
  });

  it("refuse an accountant's changes instead of ignoring them", async () => {
    const attempts: [string, string, object?][] = [
      [`/api/clients/${client.id}`, "PATCH", { name: "x" }],
      [`/api/clients/${client.id}`, "DELETE"],
      [`/api/invoices/${invoice.id}`, "PATCH", { notes: "x" }],
      [`/api/businesses/${business_id}`, "PATCH", { company: { phone: "x" } }],
      [`/api/businesses/${business_id}/obligations/ted`, "PATCH", { amount_paid: 1 }],
    ];
    for (const [path, method, body] of attempts) {
      expect((await accountant.send(path, method, body)).status, `${method} ${path}`).toBe(403);
    }
    expect((await accountant.fetch(`/api/invoices/${invoice.id}/pdf`)).status).toBe(200);
  });
});

describe("the assistants page", () => {
  it("lists the connected assistant and disconnects it at once", async () => {
    const html = await (await owner.fetch("/account/assistants")).text();
    expect(html).toContain(`${APP}/mcp`);
    expect(html).toContain("Assistant de test");

    expect((await owner.send(`/api/assistants/${clientId}`, "DELETE")).status).toBe(200);
    await expect(assistant.call("list_businesses")).rejects.toThrow();
    expect(await (await owner.fetch("/account/assistants")).text()).toContain(
      "Aucun assistant connecté"
    );
  });
});
