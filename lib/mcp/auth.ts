import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  OAuthError,
  OAuthErrorCode,
  type AuthInfo,
  type OAuthTokenVerifier,
} from "@modelcontextprotocol/server";
import type { ServiceContext } from "@/lib/services/context";

/**
 * Supabase client acting as the token's owner: the public key plus the user's
 * token, so Row Level Security decides what it can reach.
 */
function clientForToken(token: string): SupabaseClient {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }
  );
}

function readClaims(token: string): { client_id?: string; exp?: number; scope?: string } {
  return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
}

/**
 * Accepts only access tokens that Supabase Auth issued to an OAuth app the
 * user approved. Asking the auth server on every request (rather than checking
 * the signature alone) makes disconnecting an assistant effective immediately.
 */
export const tokenVerifier: OAuthTokenVerifier = {
  async verifyAccessToken(token): Promise<AuthInfo> {
    const { data, error } = await clientForToken(token).auth.getUser(token);
    if (error && (error.status === undefined || error.status >= 500)) {
      throw new Error("Auth server unavailable");
    }
    if (error || !data.user) {
      throw new OAuthError(OAuthErrorCode.InvalidToken, "Invalid or expired token");
    }

    // Verified just above. The app's own browser sessions carry no client_id.
    const claims = readClaims(token);
    if (!claims.client_id || !claims.exp) {
      throw new OAuthError(OAuthErrorCode.InvalidToken, "Token was not issued to an OAuth client");
    }
    return {
      token,
      clientId: claims.client_id,
      scopes: claims.scope?.split(" ") ?? [],
      expiresAt: claims.exp,
      extra: { userId: data.user.id, email: data.user.email },
    };
  },
};

export function contextFromAuth({ token, extra }: AuthInfo): ServiceContext {
  return {
    supabase: clientForToken(token),
    userId: extra!.userId as string,
    email: extra!.email as string | undefined,
  };
}
