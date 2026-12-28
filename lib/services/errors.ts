/**
 * A rule was broken or an operation refused. The message is in French and safe
 * to show to the user, whether they act from the app or through an assistant.
 */
export class ServiceError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
    readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

interface DbError {
  code?: string;
  message: string;
}

/**
 * Maps a Supabase/PostgREST error to a ServiceError. Permission and data
 * errors are the caller's fault and must not surface as 500s.
 */
export function fromDbError(
  error: DbError,
  fallbackMessage = "Erreur serveur"
): ServiceError {
  switch (error.code) {
    // Row-level security: not a member (or not allowed to edit) the business.
    case "42501":
      return new ServiceError("Accès refusé à cette entreprise", 403);
    // Foreign key, e.g. a client that belongs to another business.
    case "23503":
      return new ServiceError("Référence invalide pour cette entreprise", 400);
    case "23505":
      return new ServiceError("Cette référence existe déjà", 409);
    // Numeric overflow (amounts are stored as NUMERIC(10,2)).
    case "22003":
      return new ServiceError("Montant trop élevé", 400);
    // .single() matched no row (RLS hides rows from non-members).
    case "PGRST116":
      return new ServiceError("Introuvable", 404);
    default:
      console.error(fallbackMessage, error);
      return new ServiceError(fallbackMessage, 500);
  }
}
