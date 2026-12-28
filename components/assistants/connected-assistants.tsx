"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import Button from "@/components/ui/button";
import { apiRequest, errorMessage } from "@/lib/api-client";

export interface ConnectedAssistant {
  clientId: string;
  name: string;
  connectedOn: string;
}

export default function ConnectedAssistants({
  assistants,
}: {
  assistants: ConnectedAssistant[];
}) {
  const router = useRouter();
  const [revoking, setRevoking] = useState<string | null>(null);

  const revoke = async ({ clientId, name }: ConnectedAssistant) => {
    setRevoking(clientId);
    try {
      await apiRequest(`/api/assistants/${clientId}`, "DELETE");
      toast.success(`${name} n'a plus accès à votre compte`);
      router.refresh();
    } catch (error: unknown) {
      toast.error("Déconnexion impossible", { description: errorMessage(error) });
    } finally {
      setRevoking(null);
    }
  };

  if (assistants.length === 0) {
    return (
      <p className="text-sm text-stone-500 dark:text-stone-400">
        Aucun assistant connecté pour le moment.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-teal-900/5 dark:divide-stone-700">
      {assistants.map((assistant) => (
        <li
          key={assistant.clientId}
          className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-stone-800 dark:text-stone-100">
              {assistant.name}
            </p>
            <p className="text-sm text-stone-500 dark:text-stone-400">
              Connecté le {assistant.connectedOn}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={revoking !== null}
            onClick={() => revoke(assistant)}
            aria-label={`Déconnecter ${assistant.name}`}
          >
            {revoking === assistant.clientId ? "Déconnexion…" : "Déconnecter"}
          </Button>
        </li>
      ))}
    </ul>
  );
}
