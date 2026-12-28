import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getCurrentDeclarationPeriod } from "@/lib/finance/periods";
import { todayInStBarth } from "@/lib/utils/dates";
import {
  ITEM,
  MICRO_BUSINESS,
  cleanUp,
  connectUser,
  createUser,
  type Assistant,
  type Json,
} from "./helpers";

let assistant: Assistant;
let business_id: string;
const call = (name: string, args: Json = {}) => assistant.call(name, { business_id, ...args });
const today = todayInStBarth();
const period_key = getCurrentDeclarationPeriod("quarterly").key;

beforeAll(async () => {
  assistant = await connectUser(await createUser());
  business_id = (await assistant.call("create_business", MICRO_BUSINESS)).id;
});
afterAll(cleanUp);

describe("businesses", () => {
  it("are listed with the user's role", async () => {
    const { businesses } = await assistant.call("list_businesses");
    expect(businesses).toMatchObject([
      { id: business_id, company_name: "Atelier Test", role: "owner", setup_complete: true },
    ]);
  });

  it("need an activity type when the structure has one", async () => {
    const incomplete = { ...MICRO_BUSINESS, activity_type: undefined };
    await expect(assistant.call("create_business", incomplete)).rejects.toThrow("type d'activité");
  });

  it("change only the given settings", async () => {
    await call("update_company_info", { phone: "0590 00 00 00", default_currency: "USD" });
    await call("update_banking_info", { bank_name: "Banque Test", IBAN: "FR00 TEST" });
    await call("update_banking_info", { BIC: "TESTFRPP" });
    await call("update_legal_info", { siret: "000 000 000 00000" });
    await call("update_fiscal_settings", { employee_count: 2 });
    expect(await call("get_business")).toMatchObject({
      company_name: "Atelier Test",
      phone: "0590 00 00 00",
      default_currency: "USD",
      banking: { bank_name: "Banque Test", IBAN: "FR00 TEST", BIC: "TESTFRPP" },
      legal: { siret: "000 000 000 00000" },
      fiscal: { legal_form: "ei_micro", activity_type: "prestations_bnc", employee_count: 2 },
    });
    await expect(call("update_legal_info", { share_capital: 1000 })).rejects.toThrow("capital");
    await expect(call("update_banking_info")).rejects.toThrow();
    await call("update_company_info", { default_currency: "EUR" });
  });
});

describe("cotisations", () => {
  it("follow the payments, the declaration and the reserves", async () => {
    const client_id = (await call("create_client", { name: "Client" })).id;
    const invoice = await call("create_invoice", { client_id, items: [ITEM], currency: "EUR" });
    await call("mark_invoice_paid", { invoice_id: invoice.id, paid_on: today });

    const before = await call("get_cotisations");
    expect(before.period).toMatchObject({ period_key, turnover: 200, paid_invoice_count: 1 });
    expect(before.period.cotisations_due).toBeGreaterThan(0);
    expect(before.payments).toMatchObject([{ reference: invoice.reference, amount_ht_eur: 200 }]);

    const declared = await call("mark_declared", { period_key, declared_turnover: 150 });
    expect(declared).toMatchObject({
      period: { declared_turnover: 150 },
      declaration: { status: "declared", declared_on: expect.any(String) },
    });
    expect(declared.period.cotisations_due).toBeLessThan(before.period.cotisations_due);
    await expect(call("mark_declared", { period_key })).rejects.toThrow("déjà déclarée");

    await call("update_cotisation_reserve", { period_key, amount_set_aside: 40, notes: "Livret" });
    await call("update_cotisation_reserve", { period_key, amount_paid: 12.5 });
    expect((await call("get_cotisations", { period_key })).reserve).toEqual({
      amount_set_aside: 40,
      amount_paid: 12.5,
      notes: "Livret",
    });

    const undone = await call("undo_declaration", { period_key });
    expect(undone.period).toMatchObject({ declared_turnover: null });
    expect(undone.declaration.declared_on).toBeNull();
    await expect(call("undo_declaration", { period_key })).rejects.toThrow();

    expect(await call("get_dashboard")).toMatchObject({
      client_count: 1,
      revenue: { year_to_date: 200 },
      recent_documents: [{ reference: invoice.reference, status: "paid" }],
      micro_entreprise: { current_period: { period_key, turnover: 200 } },
    });
  });

  it("refuse unknown periods and other structures", async () => {
    await expect(call("get_cotisations", { period_key: "2001-Q1" })).rejects.toThrow("inconnue");
    await expect(
      call("update_cotisation_reserve", { period_key: "2001-Q1", amount_paid: 1 })
    ).rejects.toThrow("inconnue");
    const sasu = await assistant.call("create_business", {
      ...MICRO_BUSINESS,
      company_name: "Société Test",
      legal_form: "sasu",
    });
    await expect(
      assistant.call("get_cotisations", { business_id: sasu.id })
    ).rejects.toThrow("micro-entreprises");
    expect(await assistant.call("get_dashboard", { business_id: sasu.id })).toMatchObject({
      micro_entreprise: null,
    });
  });
});

describe("obligations", () => {
  it("keep what was paid", async () => {
    const { obligations } = await call("get_obligations");
    expect(obligations.length).toBeGreaterThan(0);
    const { type, amount_due } = obligations[0];
    const updated = await call("update_obligation", {
      type,
      amount_paid: amount_due,
      paid_at: today,
    });
    expect(updated.obligations.find((o: Json) => o.type === type)).toMatchObject({
      amount_due,
      amount_paid: amount_due,
      paid_at: today,
      status: "paid",
    });
  });
});

// The assistants' directories forbid promoting paid plans or linking to checkout.
it("gives the subscription, without selling one", async () => {
  const subscription = await assistant.call("get_subscription");
  expect(JSON.stringify(subscription)).not.toMatch(/https?:|billing/);
  expect(subscription).toMatchObject({
    plan: "free",
    usage: { clients: 1, invoices_this_month: 1 },
  });
});
