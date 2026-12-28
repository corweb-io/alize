"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequest, errorMessage } from "@/lib/api-client";
import type { UpdateBusinessInput } from "@/lib/services/schemas";
import { useBusinessId } from "@/lib/use-business-id";
import { toast } from "sonner";

/** Saves fields on the active business (from the /b/[businessId] route). */
export function useBusinessUpdate() {
  const router = useRouter();
  const businessId = useBusinessId();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const save = async (
    sections: UpdateBusinessInput,
    successMessage = "Entreprise mise à jour"
  ) => {
    setLoading(true);
    setError("");

    try {
      await apiRequest(`/api/businesses/${businessId}`, "PATCH", sections);

      toast.success(successMessage);
      router.refresh();
      return true;
    } catch (err: unknown) {
      const message = errorMessage(err);
      setError(message);
      toast.error("Mise à jour impossible", {
        description: message,
      });
      return false;
    } finally {
      setLoading(false);
    }
  };

  return { save, loading, error };
}
