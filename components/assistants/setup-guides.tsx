import type { ReactNode } from "react";
import { linkClass } from "@/components/public/prose";
import Card from "@/components/ui/card";

function Steps({ children }: { children: ReactNode }) {
  return (
    <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-stone-600 marker:font-semibold marker:text-teal-700 dark:text-stone-300 dark:marker:text-teal-400">
      {children}
    </ol>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <p className="mt-4 text-xs leading-relaxed text-stone-500 dark:text-stone-400">{children}</p>
  );
}

/** How to add the connector to each assistant. */
export default function SetupGuides() {
  return (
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
  );
}
