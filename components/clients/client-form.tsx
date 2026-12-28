"use client";

import { useState, useMemo } from "react";
import { businessPath } from "@/lib/business-path";
import { useBusinessId } from "@/lib/use-business-id";
import { useRouter } from "next/navigation";
import { apiRequest, errorMessage } from "@/lib/api-client";
import { toast } from "sonner";
import Input from "@/components/ui/input";
import Button from "@/components/ui/button";

interface Client {
  id?: string;
  reference: string;
  name: string;
  address?: string;
}

interface ClientFormProps {
  client?: Client;
  initialReference?: string;
}

export default function ClientForm({
  client,
  initialReference,
}: ClientFormProps) {
  const businessId = useBusinessId();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const initialFormData = useMemo(
    () => ({
      reference: client?.reference || initialReference || "",
      name: client?.name || "",
      address: client?.address || "",
    }),
    [client, initialReference]
  );

  const [formData, setFormData] = useState<Client>(initialFormData);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    if (client?.id && !formData.reference.trim()) {
      setError("La référence ne peut pas être vide");
      toast.error("La référence ne peut pas être vide");
      setLoading(false);
      return;
    }

    try {
      if (client?.id) {
        await apiRequest(`/api/clients/${client.id}`, "PATCH", formData);
        toast.success("Client mis à jour");
      } else {
        await apiRequest("/api/clients", "POST", {
          business_id: businessId,
          ...formData,
        });
        toast.success("Client créé");
        router.push(businessPath(businessId, "/clients"));
      }
      router.refresh();
    } catch (err: unknown) {
      const message = errorMessage(err);
      setError(message);
      toast.error(client ? "Mise à jour impossible" : "Création impossible", {
        description: message,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-md bg-red-50 dark:bg-red-900/20 p-4">
          <p className="text-sm text-red-800 dark:text-red-200">{error}</p>
        </div>
      )}

      <Input
        label="Référence"
        onChange={(e) =>
          setFormData({ ...formData, reference: e.target.value })
        }
        value={formData.reference}
        placeholder="Générée automatiquement si vide"
      />

      <Input
        label="Nom"
        required
        value={formData.name}
        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
      />

      <Input
        label="Adresse"
        value={formData.address}
        onChange={(e) => setFormData({ ...formData, address: e.target.value })}
      />

      <div className="flex gap-2">
        <Button type="submit" disabled={loading}>
          {loading
            ? "Enregistrement…"
            : client
              ? "Mettre à jour"
              : "Créer le client"}
        </Button>
        {client && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => router.push(businessPath(businessId, "/clients"))}
          >
            Annuler
          </Button>
        )}
      </div>
    </form>
  );
}
