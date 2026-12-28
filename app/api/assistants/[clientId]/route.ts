import { withUser } from "@/lib/api-handler";
import { ServiceError } from "@/lib/services/errors";
import { idSchema } from "@/lib/services/schemas";

/** Disconnects an assistant: its sessions end and it must ask for access again. */
export const DELETE = withUser<{ clientId: string }>(async ({ supabase }, { params }) => {
  const { error } = await supabase.auth.oauth.revokeGrant({
    clientId: idSchema.parse(params.clientId),
  });
  if (error) {
    console.error("Revoking an assistant failed:", error.message);
    throw new ServiceError("Déconnexion impossible", error.status === 404 ? 404 : 502);
  }
  return { ok: true };
});
