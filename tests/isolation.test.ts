import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getCurrentDeclarationPeriod } from "@/lib/finance/periods";
import {
  ITEM,
  MICRO_BUSINESS,
  addMember,
  admin,
  cleanUp,
  connectUser,
  createUser,
  must,
  type Assistant,
  type Json,
} from "./helpers";

/** What exists in a business, to aim tools at. */
interface Target {
  business_id: string;
  client_id: string;
  invoice_id: string;
  paid_invoice_id: string;
  payment_id: string;
  quote_id: string;
}

const period_key = getCurrentDeclarationPeriod("quarterly").key;
const READS = /^(list|get)_/;
/** Tools that don't act on an existing business. */
const GLOBAL_TOOLS = ["list_businesses", "get_subscription", "create_business"];

/** A valid call of every tool that acts on a business. */
const calls: Record<string, (t: Target) => Json> = {
  get_business: () => ({}),
  get_dashboard: () => ({}),
  update_company_info: () => ({ phone: "x" }),
  update_banking_info: () => ({ IBAN: "x" }),
  update_legal_info: () => ({ siret: "x" }),
  update_fiscal_settings: () => ({ employee_count: 9 }),
  list_clients: () => ({}),
  get_client: (t) => ({ client_id: t.client_id }),
  create_client: () => ({ name: "x" }),
  update_client: (t) => ({ client_id: t.client_id, name: "x" }),
  delete_client: (t) => ({ client_id: t.client_id, delete_documents: true }),
  list_invoices: () => ({}),
  get_invoice: (t) => ({ invoice_id: t.invoice_id }),
  create_invoice: (t) => ({ client_id: t.client_id, items: [ITEM] }),
  update_invoice: (t) => ({ invoice_id: t.invoice_id, notes: "x" }),
  delete_invoice: (t) => ({ invoice_id: t.invoice_id }),
  duplicate_invoice: (t) => ({ invoice_id: t.invoice_id }),
  cancel_invoice: (t) => ({ invoice_id: t.invoice_id }),
  mark_invoice_sent: (t) => ({ invoice_id: t.invoice_id }),
  mark_invoice_paid: (t) => ({ invoice_id: t.invoice_id, paid_on: "2026-06-01" }),
  mark_invoice_unpaid: (t) => ({ invoice_id: t.paid_invoice_id }),
  add_payment: (t) => ({ invoice_id: t.invoice_id, amount: 1, paid_on: "2026-06-01" }),
  update_payment: (t) => ({ invoice_id: t.paid_invoice_id, payment_id: t.payment_id, note: "x" }),
  delete_payment: (t) => ({ invoice_id: t.paid_invoice_id, payment_id: t.payment_id }),
  list_quotes: () => ({}),
  get_quote: (t) => ({ quote_id: t.quote_id }),
  create_quote: (t) => ({ client_id: t.client_id, items: [ITEM] }),
  update_quote: (t) => ({ quote_id: t.quote_id, notes: "x" }),
  delete_quote: (t) => ({ quote_id: t.quote_id }),
  convert_quote_to_invoice: (t) => ({ quote_id: t.quote_id }),
  get_document_pdf: (t) => ({ document_id: t.invoice_id, include_file: true }),
  get_cotisations: () => ({}),
  mark_declared: () => ({ period_key }),
  undo_declaration: () => ({ period_key }),
  update_cotisation_reserve: () => ({ period_key, amount_paid: 9 }),
  get_obligations: () => ({}),
  update_obligation: () => ({ type: "cfae", amount_paid: 9 }),
};
const names = Object.keys(calls);

let owner: Assistant;
let stranger: Assistant;
let accountant: Assistant;
let member: Assistant;
let target: Target;
let strangerTarget: Target;

async function populate(assistant: Assistant): Promise<Target> {
  const { id: business_id } = await assistant.call("create_business", MICRO_BUSINESS);
  const call = (name: string, args: Json) => assistant.call(name, { business_id, ...args });
  const { id: client_id } = await call("create_client", { name: "Secret SARL" });
  const document = { client_id, items: [ITEM] };
  const invoice = await call("create_invoice", document);
  const paid = await call("create_invoice", document);
  const { payments } = await call("mark_invoice_paid", {
    invoice_id: paid.id,
    paid_on: "2026-06-01",
  });
  const quote = await call("create_quote", document);
  await call("mark_declared", { period_key });
  return {
    business_id,
    client_id,
    invoice_id: invoice.id,
    paid_invoice_id: paid.id,
    payment_id: payments[0].id,
    quote_id: quote.id,
  };
}

/** Everything stored for the owner's business, read without RLS. */
async function snapshot() {
  const tables = [
    "clients",
    "invoices",
    "invoice_payments",
    "cotisation_reserves",
    "annual_obligations",
    "business_members",
  ];
  const rows = await Promise.all(
    tables.map(async (table) =>
      must(await admin.from(table).select("*").eq("business_id", target.business_id))
        .map((row) => JSON.stringify(row))
        .sort()
    )
  );
  const business = must(
    await admin.from("businesses").select("*").eq("id", target.business_id).single()
  );
  const items = must(
    await admin
      .from("invoice_items")
      .select("*")
      .in("invoice_id", [target.invoice_id, target.paid_invoice_id, target.quote_id])
      .order("id")
  );
  return { rows, business, items };
}

beforeAll(async () => {
  const users = await Promise.all([createUser(), createUser(), createUser(), createUser()]);
  [owner, stranger, accountant, member] = await Promise.all(users.map(connectUser));
  [target, strangerTarget] = await Promise.all([populate(owner), populate(stranger)]);
  await addMember(target.business_id, users[2], "accountant");
  await addMember(target.business_id, users[3], "member");
}, 60_000);
afterAll(cleanUp);

it("covers every tool", async () => {
  const { tools } = await owner.client.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual([...names, ...GLOBAL_TOOLS].sort());
});

describe("another user", () => {
  it("doesn't see the business", async () => {
    const { businesses } = await stranger.call("list_businesses");
    expect(businesses.map((b: Json) => b.id)).toEqual([strangerTarget.business_id]);
  });

  it("gets nothing from any tool, and changes nothing", async () => {
    const before = await snapshot();
    for (const name of names) {
      const args = { business_id: target.business_id, ...calls[name](target) };
      // Lists are the only calls that may answer: with nothing in them.
      const result = await stranger.call(name, args).catch((error: Error) => error.message);
      expect(JSON.stringify(result), name).not.toContain("Secret");
      if (/^list_/.test(name)) expect(result, name).toMatchObject({ total: 0 });
      else expect(result, name).toMatch(/introuvable/i);
    }
    expect(await snapshot()).toEqual(before);
  });

  it("can't reach the data through their own business", async () => {
    const before = await snapshot();
    for (const name of names) {
      const args = calls[name](target);
      const ids = Object.keys(args).filter((key) => key.endsWith("_id"));
      if (!ids.length) continue;
      await expect(
        stranger.call(name, { business_id: strangerTarget.business_id, ...args }),
        name
      ).rejects.toThrow(/introuvable/i);
    }
    // One of their own invoices, made out to somebody else's client.
    await expect(
      stranger.call("update_invoice", {
        business_id: strangerTarget.business_id,
        invoice_id: strangerTarget.invoice_id,
        client_id: target.client_id,
      })
    ).rejects.toThrow(/introuvable/i);
    expect(await snapshot()).toEqual(before);
  });
});

describe("the owner", () => {
  it("must name the right business for each object", async () => {
    const { id: other } = await owner.call("create_business", {
      ...MICRO_BUSINESS,
      company_name: "Autre",
    });
    const before = await snapshot();
    for (const name of names) {
      const args = calls[name](target);
      if (!Object.keys(args).some((key) => key.endsWith("_id"))) continue;
      await expect(owner.call(name, { business_id: other, ...args }), name).rejects.toThrow(
        /introuvable/i
      );
    }
    expect(await snapshot()).toEqual(before);
  });
});

describe("an accountant", () => {
  it("reads everything and changes nothing", async () => {
    expect((await accountant.call("list_businesses")).businesses).toMatchObject([
      { id: target.business_id, role: "accountant" },
    ]);
    const before = await snapshot();
    for (const name of names) {
      const args = { business_id: target.business_id, ...calls[name](target) };
      if (READS.test(name)) {
        if (name === "get_document_pdf") continue; // Not JSON; see below.
        await expect(accountant.call(name, args), name).resolves.toBeTruthy();
      } else {
        await expect(accountant.call(name, args), name).rejects.toThrow(
          /lecture seule|Seuls les propriétaires/
        );
      }
    }
    expect(await snapshot()).toEqual(before);
    expect(
      await accountant.call("get_document_pdf", {
        business_id: target.business_id,
        document_id: target.invoice_id,
      })
    ).toHaveProperty("download_url");
  });
});

describe("a member", () => {
  it("edits documents but not the business's settings", async () => {
    const before = await snapshot();
    for (const name of names.filter((n) => /^update_(company|banking|legal|fiscal)/.test(n))) {
      await expect(
        member.call(name, { business_id: target.business_id, ...calls[name](target) }),
        name
      ).rejects.toThrow("Seuls les propriétaires");
    }
    expect(await snapshot()).toEqual(before);
    await member.call("update_client", {
      business_id: target.business_id,
      client_id: target.client_id,
      address: "Flamands",
    });
  });
});
