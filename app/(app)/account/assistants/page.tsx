import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import ConnectedAssistants from "@/components/assistants/connected-assistants";
import CopyUrl from "@/components/assistants/copy-url";
import SetupGuides, { Note } from "@/components/assistants/setup-guides";
import PageHeader from "@/components/layout/page-header";
import Card from "@/components/ui/card";
import { linkClass } from "@/components/public/prose";
import { mcpUrl, originFromHeaders } from "@/lib/mcp/urls";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Assistants IA" };

export default async function AssistantsPage() {
  const supabase = await createClient();
  const [requestHeaders, { data: grants, error }] = await Promise.all([
    headers(),
    supabase.auth.oauth.listGrants(),
  ]);
  if (error) console.error("Listing assistants failed:", error.message);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assistants IA"
        description="Connectez Claude, ChatGPT ou un autre assistant à Alizé, puis demandez-lui de créer une facture, d'enregistrer un paiement ou de faire le point sur vos cotisations."
      />

      <Card title="Adresse du connecteur">
        <CopyUrl url={mcpUrl(originFromHeaders(requestHeaders)).href} />
        <Note>
          Collez cette adresse dans votre assistant, puis connectez-vous avec votre
          compte Alizé. Aucun mot de passe ni clé à copier. Exemples et problèmes courants :{" "}
          <Link href="/aide/connecteur" className={linkClass}>
            guide du connecteur
          </Link>
          .
        </Note>
      </Card>

      <SetupGuides />

      <Card title="Assistants connectés">
        {error ? (
          <p className="text-sm text-stone-500 dark:text-stone-400">
            La liste des assistants est indisponible pour le moment.
          </p>
        ) : (
          <ConnectedAssistants
            assistants={grants.map(({ client, granted_at }) => ({
              clientId: client.id,
              name: client.name || "Application sans nom",
              connectedOn: formatDate(granted_at),
            }))}
          />
        )}
      </Card>

      <Card title="Ce qu'un assistant peut faire">
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-stone-600 dark:text-stone-300">
          <li>
            Il agit avec vos droits, sur toutes vos entreprises : il peut consulter,
            créer, modifier et supprimer ce que vous pouvez gérer ici.
          </li>
          <li>
            Relisez toujours ce qu&apos;il propose avant d&apos;accepter, surtout une
            suppression, une annulation ou un changement de coordonnées bancaires.
          </li>
          <li>
            Il n&apos;envoie pas vos factures, ne paie rien et ne déclare rien à la CPS à
            votre place.
          </li>
          <li>
            Les données qu&apos;il consulte sont transmises à son éditeur (Anthropic,
            OpenAI…) et soumises à ses conditions.
          </li>
        </ul>
      </Card>
    </div>
  );
}
