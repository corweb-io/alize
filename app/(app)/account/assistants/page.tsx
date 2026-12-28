import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import ConnectedAssistants from "@/components/assistants/connected-assistants";
import CopyUrl from "@/components/assistants/copy-url";
import PageHeader from "@/components/layout/page-header";
import Card from "@/components/ui/card";
import { mcpUrl, originFromHeaders } from "@/lib/mcp/urls";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils/format";

export const metadata: Metadata = { title: "Assistants IA" };

const linkClass = "font-medium text-teal-800 hover:underline dark:text-teal-300";

function Steps({ children }: { children: ReactNode }) {
  return (
    <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-stone-600 marker:font-semibold marker:text-teal-700 dark:text-stone-300 dark:marker:text-teal-400">
      {children}
    </ol>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className="mt-4 text-xs leading-relaxed text-stone-500 dark:text-stone-400">{children}</p>
  );
}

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
          compte Alizé. Aucun mot de passe ni clé à copier.
        </Note>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Claude">
          <Steps>
            <li>
              Ouvrez la page{" "}
              <a
                href="https://claude.ai/customize/connectors"
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                Connecteurs de Claude
              </a>
              .
            </li>
            <li>Ajoutez un connecteur personnalisé et collez l&apos;adresse ci-dessus.</li>
            <li>Continuez avec l&apos;enregistrement automatique, puis autorisez l&apos;accès sur la page Alizé.</li>
            <li>Dans une conversation, demandez par exemple «&nbsp;Quelles factures sont en retard&nbsp;?&nbsp;».</li>
          </Steps>
          <Note>
            La formule gratuite de Claude est limitée à un connecteur personnalisé. Avec
            une formule Team ou Enterprise, un propriétaire de l&apos;organisation doit
            d&apos;abord l&apos;ajouter.
          </Note>
        </Card>

        <Card title="ChatGPT">
          <Steps>
            <li>
              Ouvrez la page{" "}
              <a
                href="https://chatgpt.com/plugins"
                target="_blank"
                rel="noopener noreferrer"
                className={linkClass}
              >
                Plugins de ChatGPT
              </a>
              .
            </li>
            <li>Ajoutez un serveur MCP personnalisé, nommez-le «&nbsp;Alizé&nbsp;» et collez l&apos;adresse ci-dessus.</li>
            <li>Choisissez la connexion OAuth, puis autorisez l&apos;accès sur la page Alizé.</li>
          </Steps>
          <Note>
            Cette option dépend de votre formule ChatGPT et peut devoir être activée par
            l&apos;administrateur de votre espace.
          </Note>
        </Card>
      </div>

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
