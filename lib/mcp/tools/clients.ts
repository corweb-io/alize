import { z } from "zod";
import { businessPath } from "@/lib/business-path";
import {
  countDeletableDocuments,
  createClientRecord,
  deleteClientRecord,
  getClient,
  listClients,
  updateClientRecord,
} from "@/lib/services/clients";
import { listDocuments } from "@/lib/services/documents";
import { ServiceError } from "@/lib/services/errors";
import { createClientSchema, idSchema, updateClientSchema } from "@/lib/services/schemas";
import type { Client } from "@/lib/types/database";
import { businessId, paging, type ToolContext } from "../tool";
import { presentListedDocument } from "./documents";

const clientId = idSchema.describe("Identifiant (id) du client, donné par list_clients");

export function registerClientTools({ ctx, origin, define }: ToolContext) {
  const present = (
    client: Pick<Client, "id" | "reference" | "name" | "address">,
    business: string
  ) => ({
    id: client.id,
    reference: client.reference,
    name: client.name,
    address: client.address,
    url: `${origin}${businessPath(business, `/clients/${client.id}`)}`,
  });

  define({
    name: "list_clients",
    title: "Lister les clients",
    description: "Clients d'une entreprise, par ordre alphabétique, avec recherche par nom ou référence.",
    effect: "read",
    input: z.object({
      business_id: businessId,
      search: z.string().max(200).optional().describe("Texte contenu dans le nom ou la référence"),
      ...paging,
    }),
    run: async ({ business_id, ...options }) => {
      const { clients, total } = await listClients(ctx, business_id, options);
      return { total, clients: clients.map((client) => present(client, business_id)) };
    },
  });

  define({
    name: "get_client",
    title: "Voir un client",
    description: "Fiche d'un client et ses 20 derniers documents.",
    effect: "read",
    input: z.object({ business_id: businessId, client_id: clientId }),
    run: async ({ business_id, client_id }) => {
      const client = await getClient(ctx, client_id, business_id);
      const { documents, total } = await listDocuments(ctx, business_id, {
        types: ["invoice", "quote", "credit_note"],
        clientId: client_id,
        limit: 20,
      });
      return {
        ...present(client, business_id),
        document_count: total,
        documents: documents.map((doc) => presentListedDocument(doc)),
      };
    },
  });

  define({
    name: "create_client",
    title: "Créer un client",
    description:
      "Ajoute un client. Vérifiez d'abord avec list_clients qu'il n'existe pas déjà.",
    effect: "add",
    input: createClientSchema.extend({ business_id: businessId }),
    run: async ({ business_id, ...input }) =>
      present(await createClientRecord(ctx, business_id, input), business_id),
  });

  define({
    name: "update_client",
    title: "Modifier un client",
    description:
      "Modifie les champs fournis d'un client. Les documents affichent toujours sa fiche actuelle : ses factures existantes changent aussi.",
    effect: "change",
    input: updateClientSchema.extend({ business_id: businessId, client_id: clientId }),
    run: async ({ business_id, client_id, ...input }) => {
      if (!Object.values(input).some((value) => value !== undefined)) {
        throw new ServiceError("Aucune modification demandée");
      }
      return present(await updateClientRecord(ctx, client_id, input, business_id), business_id);
    },
  });

  define({
    name: "delete_client",
    title: "Supprimer un client",
    description:
      "Supprime définitivement un client ET tous ses devis et factures en brouillon. Impossible s'il a des factures émises ou des avoirs, qui doivent être conservés. S'il a d'autres documents, l'outil refuse et en donne le nombre : ne recommencez avec delete_documents qu'après l'accord explicite de l'utilisateur sur cette perte.",
    effect: "change",
    input: z.object({
      business_id: businessId,
      client_id: clientId,
      delete_documents: z
        .boolean()
        .default(false)
        .describe("true si l'utilisateur accepte de perdre aussi tous les documents de ce client"),
    }),
    run: async ({ business_id, client_id, delete_documents }) => {
      const client = await getClient(ctx, client_id, business_id);
      const count = await countDeletableDocuments(ctx, client);
      if (count > 0 && !delete_documents) {
        throw new ServiceError(
          `${client.name} a ${count} document(s), qui seraient supprimés avec sa fiche. Demandez l'accord explicite de l'utilisateur avant de recommencer avec delete_documents: true`,
          409,
          { document_count: count }
        );
      }
      await deleteClientRecord(ctx, client_id, business_id);
      return { deleted: true, name: client.name, deleted_documents: count };
    },
  });
}
