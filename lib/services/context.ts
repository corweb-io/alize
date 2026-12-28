import type { SupabaseClient } from "@supabase/supabase-js";
import { ServiceError, fromDbError } from "./errors";

/**
 * Who is acting. `supabase` must carry that user's own session (cookies in the
 * app, access token for assistants) so Row Level Security applies: services
 * never take a service-role client.
 */
export interface ServiceContext {
  supabase: SupabaseClient;
  userId: string;
  email?: string;
}

const READ_ONLY = "Votre accès à cette entreprise est en lecture seule";

async function hasRole(
  { supabase }: ServiceContext,
  businessId: string,
  roles: string[]
): Promise<boolean> {
  const { data, error } = await supabase.rpc("has_business_role", {
    p_business_id: businessId,
    p_roles: roles,
  });
  if (error) throw fromDbError(error);
  return Boolean(data);
}

async function requireRole(
  ctx: ServiceContext,
  businessId: string,
  roles: string[],
  message: string
) {
  if (await hasRole(ctx, businessId, roles)) return;
  // Not a member at all: indistinguishable from a business that doesn't exist.
  if (!(await hasRole(ctx, businessId, ["owner", "admin", "member", "accountant"]))) {
    throw new ServiceError("Entreprise introuvable", 404);
  }
  throw new ServiceError(message, 403);
}

/**
 * RLS already blocks these writes, but silently for updates and deletes (zero
 * rows, no error). Checking first gives the user a clear answer.
 */
export function requireEditor(ctx: ServiceContext, businessId: string) {
  return requireRole(ctx, businessId, ["owner", "admin", "member"], READ_ONLY);
}

export function requireAdmin(ctx: ServiceContext, businessId: string) {
  return requireRole(
    ctx,
    businessId,
    ["owner", "admin"],
    "Seuls les propriétaires et administrateurs peuvent modifier les paramètres de l'entreprise"
  );
}
