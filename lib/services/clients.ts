import type { z } from "zod";
import type { Client } from "@/lib/types/database";
import { requireEditor, type ServiceContext } from "./context";
import { ServiceError, fromDbError } from "./errors";
import { fetchPage } from "./paging";
import type { createClientSchema, updateClientSchema } from "./schemas";

const NOT_FOUND = "Client introuvable";

/** Quotes a value for a PostgREST ilike filter, matching it literally. */
function containsPattern(search: string): string {
  const literal = search.replace(/[\\%_]/g, "\\$&");
  return `"%${literal.replace(/[\\"]/g, "\\$&")}%"`;
}

export async function listClients(
  { supabase }: ServiceContext,
  businessId: string,
  { search, limit = 50, offset = 0 }: { search?: string; limit?: number; offset?: number } = {}
) {
  let query = supabase
    .from("clients")
    .select("id, reference, name, address, created_at", { count: "exact" })
    .eq("business_id", businessId)
    .order("name")
    .order("id");

  if (search?.trim()) {
    const pattern = containsPattern(search.trim());
    query = query.or(`name.ilike.${pattern},reference.ilike.${pattern}`);
  }

  const { data, count, error } = await fetchPage(query, offset, limit);
  if (error) throw fromDbError(error);
  const clients = data ?? [];
  return { clients, total: count ?? clients.length };
}

export async function getClient(
  { supabase }: ServiceContext,
  clientId: string,
  businessId?: string
): Promise<Client> {
  let query = supabase.from("clients").select("*").eq("id", clientId);
  if (businessId) query = query.eq("business_id", businessId);
  const { data, error } = await query.maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw new ServiceError(NOT_FOUND, 404);
  return data as Client;
}

export async function createClientRecord(
  ctx: ServiceContext,
  businessId: string,
  input: z.infer<typeof createClientSchema>
) {
  await requireEditor(ctx, businessId);
  const { data, error } = await ctx.supabase
    .from("clients")
    .insert({
      business_id: businessId,
      // Assigned by a DB trigger when omitted.
      reference: input.reference || null,
      name: input.name,
      address: input.address || null,
    })
    .select("id, reference, name, address")
    .single();
  if (error) throw fromDbError(error);
  return data;
}

export async function updateClientRecord(
  ctx: ServiceContext,
  clientId: string,
  input: z.infer<typeof updateClientSchema>,
  businessId?: string
) {
  const client = await getClient(ctx, clientId, businessId);
  await requireEditor(ctx, client.business_id);

  const { data, error } = await ctx.supabase
    .from("clients")
    .update({
      ...(input.name !== undefined && { name: input.name }),
      ...(input.reference !== undefined && { reference: input.reference }),
      ...(input.address !== undefined && { address: input.address || null }),
      updated_at: new Date().toISOString(),
    })
    .eq("id", clientId)
    .select("id, reference, name, address")
    .maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw new ServiceError(NOT_FOUND, 404);
  return data;
}

const hasIssuedInvoices = () =>
  new ServiceError(
    "Ce client a des factures émises, qui doivent être conservées : il ne peut pas être supprimé",
    409
  );

/**
 * Number of quotes and drafts that deleting a client removes. Refuses when the
 * client has issued invoices or credit notes, which must be kept.
 */
export async function countDeletableDocuments(
  ctx: ServiceContext,
  client: Pick<Client, "id" | "business_id">
): Promise<number> {
  await requireEditor(ctx, client.business_id);
  const documents = () =>
    ctx.supabase
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .eq("client_id", client.id);
  const [all, issued] = await Promise.all([
    documents(),
    documents().neq("document_type", "quote").neq("status", "draft"),
  ]);
  const error = all.error ?? issued.error;
  if (error) throw fromDbError(error);
  if (issued.count) throw hasIssuedInvoices();
  return all.count ?? 0;
}

/** Deletes a client and, by cascade, their quotes and draft invoices. */
export async function deleteClientRecord(
  ctx: ServiceContext,
  clientId: string,
  businessId?: string
) {
  const client = await getClient(ctx, clientId, businessId);
  await countDeletableDocuments(ctx, client);

  const { data, error } = await ctx.supabase
    .from("clients")
    .delete()
    .eq("id", clientId)
    .select("id");
  // The DB refuses too, e.g. when an invoice was issued in the meantime.
  if (error?.message.includes("issued_invoice")) throw hasIssuedInvoices();
  if (error) throw fromDbError(error);
  if (!data.length) throw new ServiceError(NOT_FOUND, 404);
  return client;
}
