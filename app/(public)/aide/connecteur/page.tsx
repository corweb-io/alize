import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import CopyUrl from "@/components/assistants/copy-url";
import SetupGuides from "@/components/assistants/setup-guides";
import PageHeader from "@/components/layout/page-header";
import { List, Section, SupportEmail, linkClass } from "@/components/public/prose";
import { mcpUrl, originFromHeaders } from "@/lib/mcp/urls";

export const metadata: Metadata = {
  title: "Connecteur pour assistants IA",
  description:
    "Utiliser Alizé depuis Claude, ChatGPT ou un autre assistant : installation, exemples et problèmes courants.",
};

const EXAMPLES = [
  "Quelles factures sont en retard, et combien me doit-on au total ?",
  "Crée une facture pour Villa Marine : 3 heures de maintenance à 80 €, échéance à 30 jours.",
  "Villa Marine a payé la facture F-000012 hier par virement. Enregistre le paiement.",
  "Combien dois-je mettre de côté pour mes cotisations CPS ce trimestre ?",
  "Convertis le devis D-000004 en facture.",
];

export default async function ConnectorGuidePage() {
  const url = mcpUrl(originFromHeaders(await headers())).href;

  return (
    <>
      <PageHeader
        title="Connecteur pour assistants IA"
        description="Gérez vos factures, devis, paiements et cotisations Alizé en discutant avec Claude, ChatGPT ou un autre assistant compatible MCP."
      />

      <Section title="Avant de commencer">
        <List>
          <li>
            Un compte Alizé, gratuit ou Pro.{" "}
            <Link href="/login" className={linkClass}>
              Créez-le
            </Link>{" "}
            avec votre adresse email.
          </li>
          <li>Un assistant qui accepte les connecteurs MCP distants.</li>
        </List>
        <p>Adresse du connecteur :</p>
        <CopyUrl url={url} />
      </Section>

      <SetupGuides />

      <Section title="Exemples de demandes">
        <List>
          {EXAMPLES.map((example) => (
            <li key={example}>«&nbsp;{example}&nbsp;»</li>
          ))}
        </List>
      </Section>

      <Section title="Ce que le connecteur peut faire">
        <List>
          <li>
            <strong>Consulter</strong> vos entreprises, clients, factures, avoirs, devis,
            paiements, cotisations et obligations, et obtenir un PDF.
          </li>
          <li>
            <strong>Créer</strong> une entreprise, un client, une facture, un devis ou un paiement
            reçu.
          </li>
          <li>
            <strong>Modifier, supprimer ou annuler</strong> ces données, dans la limite de votre
            rôle. Un comptable a un accès en lecture seule.
          </li>
        </List>
        <p>
          Il ne déplace jamais d&apos;argent : enregistrer un paiement note seulement une somme que
          vous avez déjà reçue. Il n&apos;envoie pas vos factures et ne déclare rien à la CPS.
        </p>
      </Section>

      <Section title="Sécurité et accès">
        <List>
          <li>Vous vous connectez sur Alizé ; l&apos;assistant ne voit jamais votre code.</li>
          <li>
            Relisez les montants, les dates et le client avant d&apos;accepter une action, surtout
            une suppression ou un changement de coordonnées bancaires.
          </li>
          <li>
            Pour retirer l&apos;accès, ouvrez{" "}
            <Link href="/account/assistants" className={linkClass}>
              Assistants IA
            </Link>{" "}
            dans Alizé et déconnectez l&apos;assistant.
          </li>
          <li>
            Le traitement de vos données est décrit dans la{" "}
            <Link href="/confidentialite" className={linkClass}>
              politique de confidentialité
            </Link>
            .
          </li>
        </List>
      </Section>

      <Section title="Problèmes courants">
        <List>
          <li>
            <strong>«&nbsp;Demande expirée&nbsp;»</strong> : relancez la connexion depuis
            l&apos;assistant, puis autorisez-la avec le même compte Alizé.
          </li>
          <li>
            <strong>L&apos;assistant ne trouve pas vos données</strong> : vérifiez l&apos;adresse
            email du compte connecté, puis précisez le nom de l&apos;entreprise.
          </li>
          <li>
            <strong>Une modification est refusée</strong> : votre rôle est peut-être en lecture
            seule, ou le document ne peut plus être modifié (facture annulée, avoir).
          </li>
          <li>
            <strong>L&apos;assistant demande de se reconnecter</strong> : acceptez, ou retirez puis
            ajoutez à nouveau le connecteur.
          </li>
        </List>
        <p>
          Toujours bloqué ? Écrivez à <SupportEmail />.
        </p>
      </Section>
    </>
  );
}
