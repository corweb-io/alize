import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays, todayInStBarth } from "@/lib/utils/dates";
import {
  ITEM,
  MICRO_BUSINESS,
  admin,
  cleanUp,
  connectUser,
  createUser,
  must,
  type Assistant,
  type Json,
} from "./helpers";

let assistant: Assistant;
let business_id: string;
let client_id: string;
const today = todayInStBarth();

/** Calls a tool on the test business. */
const call = (name: string, args: Json = {}) => assistant.call(name, { business_id, ...args });
const newInvoice = (args: Json = {}) =>
  call("create_invoice", { client_id, items: [ITEM], ...args });

beforeAll(async () => {
  assistant = await connectUser(await createUser());
  business_id = (await assistant.call("create_business", MICRO_BUSINESS)).id;
  client_id = (await call("create_client", { name: "Hôtel Exemple", address: "Gustavia" })).id;
});
afterAll(cleanUp);

describe("clients", () => {
  it("creates, finds, edits and deletes", async () => {
    const created = await call("create_client", { name: "Villa 100% (Est)" });
    expect(created.reference).toMatch(/^C-\d{6}$/);
    // The search text is taken literally, wildcards and separators included.
    for (const search of ["100% (e", created.reference]) {
      const { clients } = await call("list_clients", { search });
      expect(clients.map((c: Json) => c.id)).toEqual([created.id]);
    }
    expect((await call("list_clients", { search: "%,name.ilike.*" })).total).toBe(0);

    const updated = await call("update_client", { client_id: created.id, address: "Lorient" });
    expect(updated).toMatchObject({ name: "Villa 100% (Est)", address: "Lorient" });
    await call("delete_client", { client_id: created.id });
    await expect(call("get_client", { client_id: created.id })).rejects.toThrow("introuvable");
  });

  it("deletes a client's documents only when told to", async () => {
    const { id } = await call("create_client", { name: "Client à documents" });
    const invoice = await newInvoice({ client_id: id });
    await expect(call("delete_client", { client_id: id })).rejects.toMatchObject({
      body: { document_count: 1 },
    });
    expect((await call("get_invoice", { invoice_id: invoice.id })).id).toBe(invoice.id);
    expect(
      await call("delete_client", { client_id: id, delete_documents: true })
    ).toMatchObject({ deleted_documents: 1 });
    await expect(call("get_invoice", { invoice_id: invoice.id })).rejects.toThrow("introuvable");
  });
});

describe("invoices", () => {
  it("are numbered drafts with computed totals and the app's defaults", async () => {
    const first = await newInvoice({
      items: [ITEM, { description: "Remise", unit_price_ht: -20.5, quantity: 1, unit: "unit" }],
      service_period: "octobre 2026",
    });
    expect(first).toMatchObject({
      type: "invoice",
      status: "draft",
      invoice_date: today,
      due_date: addDays(today, 30),
      currency: "EUR",
      total_ht: 179.5,
      total_ttc: 179.5,
      vat: 0,
      remaining: 179.5,
      service_period: "octobre 2026",
      client: { name: "Hôtel Exemple" },
    });
    const second = await newInvoice({ vat_applicable: true });
    expect(second).toMatchObject({ total_ht: 200, vat: 40, total_ttc: 240 });
    const number = (reference: string) => Number(reference.replace(/\D/g, ""));
    expect(number(second.reference)).toBe(number(first.reference) + 1);
  });

  it("refuse invalid input, including unknown fields", async () => {
    await expect(newInvoice({ items: [] })).rejects.toThrow();
    await expect(newInvoice({ items: [{ ...ITEM, unit_price_ht: 0 }] })).rejects.toThrow();
    await expect(newInvoice({ items: [{ ...ITEM, unit_price_ht: 1.005 }] })).rejects.toThrow();
    await expect(newInvoice({ invoice_date: "31/12/2026" })).rejects.toThrow();
    await expect(newInvoice({ date: "2026-12-31" })).rejects.toThrow();
  });

  it("change only the given fields, and keep their lines", async () => {
    const invoice = await newInvoice({ notes: "Merci" });
    const updated = await call("update_invoice", { invoice_id: invoice.id, due_date: "2030-01-31" });
    expect(updated).toMatchObject({
      due_date: "2030-01-31",
      notes: "Merci",
      total_ht: 200,
      version: "1.1",
    });
    const replaced = await call("update_invoice", {
      invoice_id: invoice.id,
      items: [{ description: "Forfait", unit_price_ht: 75, quantity: 1.5, unit: "day" }],
    });
    expect(replaced.items).toMatchObject([{ description: "Forfait", unit: "day", total_ht: 112.5 }]);
  });

  it("can't take another's number", async () => {
    const [a, b] = [await newInvoice(), await newInvoice()];
    await expect(
      call("update_invoice", { invoice_id: b.id, reference: a.reference })
    ).rejects.toThrow("existe déjà");
  });

  it("are duplicated as a new draft, in the same currency", async () => {
    const source = await newInvoice({ currency: "CAD", invoice_date: "2026-01-05" });
    const copy = await call("duplicate_invoice", { invoice_id: source.id });
    expect(copy).toMatchObject({
      status: "draft",
      currency: "CAD",
      invoice_date: today,
      total_ht: 200,
    });
    expect(copy.reference).not.toBe(source.reference);
  });

  it("are listed with their real status", async () => {
    const late = await newInvoice({ invoice_date: "2026-01-01", due_date: "2026-01-31" });
    await call("mark_invoice_sent", { invoice_id: late.id });
    const { invoices } = await call("list_invoices", { status: "overdue" });
    expect(invoices.map((i: Json) => i.id)).toContain(late.id);
    const sent = await call("list_invoices", { status: "sent" });
    expect(sent.invoices.map((i: Json) => i.id)).not.toContain(late.id);
    const page = await call("list_invoices", { limit: 1, offset: 1 });
    expect(page.invoices).toHaveLength(1);
    expect(page.total).toBeGreaterThan(1);
  });

  it.each([
    ["list_invoices", "invoices"],
    ["list_quotes", "quotes"],
    ["list_clients", "clients"],
  ])("%s returns an empty page past the end", async (tool, key) => {
    const { total } = await call(tool);
    expect(await call(tool, { offset: total + 5 })).toEqual({ total, [key]: [] });
  });

  it("stay drafts past their due date until they are sent", async () => {
    const draft = await newInvoice({ invoice_date: "2026-01-01", due_date: "2026-01-31" });
    expect(draft.status).toBe("draft");
    const ids = async (status: string) =>
      (await call("list_invoices", { status })).invoices.map((i: Json) => i.id);
    expect(await ids("draft")).toContain(draft.id);
    expect(await ids("overdue")).not.toContain(draft.id);
  });

  it("can't be deleted once issued, even with their client", async () => {
    const client = await call("create_client", { name: "Client facturé" });
    const { id: invoice_id } = await newInvoice({ client_id: client.id });
    await call("mark_invoice_sent", { invoice_id });
    const refusesBoth = async () => {
      await expect(call("delete_invoice", { invoice_id })).rejects.toThrow(/avoir/);
      for (const delete_documents of [false, true]) {
        await expect(
          call("delete_client", { client_id: client.id, delete_documents })
        ).rejects.toThrow("factures émises");
      }
      // The database refuses too, whoever asks.
      for (const [table, id] of [["invoices", invoice_id], ["clients", client.id]]) {
        const { error } = await admin.from(table).delete().eq("id", id);
        expect(error?.message, table).toBe("issued_invoice");
      }
    };
    await refusesBoth();
    await call("mark_invoice_paid", { invoice_id, paid_on: "2026-06-01" });
    await refusesBoth();
    await call("mark_invoice_unpaid", { invoice_id });
    const { credit_note } = await call("cancel_invoice", { invoice_id });
    await refusesBoth();
    const { error } = await admin.from("invoices").delete().eq("id", credit_note.id);
    expect(error?.message).toBe("issued_invoice");
    expect((await call("get_invoice", { invoice_id })).status).toBe("cancelled");
  });

  it("can be deleted as drafts", async () => {
    const invoice = await newInvoice();
    expect(await call("delete_invoice", { invoice_id: invoice.id })).toEqual({
      deleted: true,
      reference: invoice.reference,
    });
    const items = must(
      await admin.from("invoice_items").select("id").eq("invoice_id", invoice.id)
    );
    expect(items).toEqual([]);
  });
});

describe("payments", () => {
  it("decide the status, down to the cent", async () => {
    const { id: invoice_id } = await newInvoice();
    await call("mark_invoice_sent", { invoice_id });
    await expect(call("mark_invoice_sent", { invoice_id })).rejects.toThrow("brouillon");

    const partial = await call("add_payment", { invoice_id, amount: 50.25, paid_on: "2026-06-01" });
    expect(partial).toMatchObject({ status: "sent", paid: 50.25, remaining: 149.75 });
    await expect(
      call("add_payment", { invoice_id, amount: 149.76, paid_on: "2026-06-02" })
    ).rejects.toMatchObject({ body: { remaining: 149.75 } });

    const payment_id = partial.payments[0].id;
    await expect(
      call("update_payment", { invoice_id, payment_id, amount: 200.01 })
    ).rejects.toThrow("dépasse");
    const paid = await call("update_payment", { invoice_id, payment_id, amount: 200 });
    expect(paid).toMatchObject({ status: "paid", remaining: 0 });

    const unpaid = await call("delete_payment", { invoice_id, payment_id });
    expect(unpaid).toMatchObject({ paid: 0, remaining: 200, payments: [] });
    expect(unpaid.status).not.toBe("paid");
  });

  it("settle or reopen an invoice in one step", async () => {
    const { id: invoice_id } = await newInvoice();
    await call("add_payment", { invoice_id, amount: 80, paid_on: "2026-06-01" });
    const paid = await call("mark_invoice_paid", { invoice_id, paid_on: "2026-07-01" });
    expect(paid.status).toBe("paid");
    expect(paid.payments).toMatchObject([
      { amount: 80, paid_on: "2026-06-01" },
      { amount: 120, paid_on: "2026-07-01" },
    ]);
    await expect(
      call("mark_invoice_paid", { invoice_id, paid_on: "2026-07-01" })
    ).rejects.toThrow("déjà");
    expect(await call("mark_invoice_unpaid", { invoice_id })).toMatchObject({
      status: "sent",
      payments: [],
    });
  });

  it("can't be dated in the future", async () => {
    const { id: invoice_id } = await newInvoice();
    const paid_on = addDays(today, 3);
    await expect(call("mark_invoice_paid", { invoice_id, paid_on })).rejects.toThrow("futur");
    await expect(call("add_payment", { invoice_id, amount: 1, paid_on })).rejects.toThrow("futur");
  });
});

describe("cancelling", () => {
  it("issues a credit note, after which nothing can change", async () => {
    const invoice = await newInvoice({ vat_applicable: true });
    const invoice_id = invoice.id;
    const { credit_note } = await call("cancel_invoice", { invoice_id, reason: "Erreur" });
    expect(credit_note).toMatchObject({
      type: "credit_note",
      total_ttc: -240,
      cancels_invoice: { reference: invoice.reference },
    });
    expect(await call("get_invoice", { invoice_id })).toMatchObject({
      status: "cancelled",
      cancelled_by_credit_note: { reference: credit_note.reference },
    });

    const refused: [string, Json][] = [
      ["cancel_invoice", {}],
      ["update_invoice", { notes: "x" }],
      ["delete_invoice", {}],
      ["mark_invoice_sent", {}],
      ["mark_invoice_paid", { paid_on: "2026-06-01" }],
      ["mark_invoice_unpaid", {}],
      ["add_payment", { amount: 1, paid_on: "2026-06-01" }],
    ];
    for (const [tool, args] of refused) {
      await expect(call(tool, { invoice_id, ...args }), tool).rejects.toThrow(/annulée/);
      await expect(call(tool, { invoice_id: credit_note.id, ...args }), tool).rejects.toThrow();
    }
    const list = await call("list_invoices", { type: "credit_note" });
    expect(list.invoices.map((i: Json) => i.id)).toContain(credit_note.id);
  });

  it("requires removing the payments first", async () => {
    const { id: invoice_id } = await newInvoice();
    await call("add_payment", { invoice_id, amount: 10, paid_on: "2026-06-01" });
    await expect(call("cancel_invoice", { invoice_id })).rejects.toThrow("paiements");
  });
});

describe("quotes", () => {
  it("become an invoice once, then stay as they are", async () => {
    const quote = await call("create_quote", { client_id, items: [ITEM], currency: "USD" });
    expect(quote).toMatchObject({ type: "quote", status: "draft" });
    await call("update_quote", { quote_id: quote.id, notes: "Valable 30 jours" });

    const invoice = await call("convert_quote_to_invoice", { quote_id: quote.id });
    expect(invoice).toMatchObject({ type: "invoice", status: "draft", currency: "USD", total_ht: 200 });
    expect(await call("get_quote", { quote_id: quote.id })).toMatchObject({
      status: "accepted",
      converted_to_invoice_id: invoice.id,
    });
    await expect(
      call("convert_quote_to_invoice", { quote_id: quote.id })
    ).rejects.toMatchObject({ body: { invoiceId: invoice.id } });
    await expect(call("update_quote", { quote_id: quote.id, notes: "x" })).rejects.toThrow("converti");
  });

  it("create a single invoice when converted twice at once", async () => {
    const quote = await call("create_quote", { client_id, items: [ITEM] });
    const results = await Promise.allSettled(
      [1, 2].map(() => call("convert_quote_to_invoice", { quote_id: quote.id }))
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const invoices = must(
      await admin.from("invoices").select("id").eq("source_quote_id", quote.id)
    );
    expect(invoices).toHaveLength(1);
  });

  it("aren't invoices", async () => {
    const quote = await call("create_quote", { client_id, items: [ITEM] });
    const invoice = await newInvoice();
    await expect(call("get_invoice", { invoice_id: quote.id })).rejects.toThrow("introuvable");
    await expect(call("delete_invoice", { invoice_id: quote.id })).rejects.toThrow("introuvable");
    await expect(call("delete_quote", { quote_id: invoice.id })).rejects.toThrow("introuvable");
    await call("delete_quote", { quote_id: quote.id });
    expect((await call("list_quotes")).quotes.map((q: Json) => q.id)).not.toContain(quote.id);
  });
});

describe("PDF", () => {
  it("is a link, or a file on request", async () => {
    const invoice = await newInvoice();
    const link = await call("get_document_pdf", { document_id: invoice.id });
    expect(link.download_url).toBe(`http://127.0.0.1:3000/api/invoices/${invoice.id}/pdf`);

    const result = await assistant.client.callTool({
      name: "get_document_pdf",
      arguments: { business_id, document_id: invoice.id, include_file: true },
    });
    const file = (result.content as Json[]).find((part) => part.type === "resource")!.resource;
    expect(file.mimeType).toBe("application/pdf");
    expect(Buffer.from(file.blob, "base64").subarray(0, 5).toString()).toBe("%PDF-");
  });
});
