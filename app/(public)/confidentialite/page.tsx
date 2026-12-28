import type { Metadata } from "next";
import Link from "next/link";
import PageHeader from "@/components/layout/page-header";
import { List, Section, SupportEmail, linkClass } from "@/components/public/prose";
import { LEGAL_UPDATED_ON, PUBLISHER } from "@/lib/publisher";

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description: "Les données qu'Alizé enregistre, pourquoi, avec qui et combien de temps.",
};

export default function PrivacyPage() {
  return (
    <>
      <PageHeader
        title="Politique de confidentialité"
        description={`Dernière mise à jour : ${LEGAL_UPDATED_ON}`}
      />

      <Section title="Qui est responsable de vos données">
        <p>
          Alizé est édité par {PUBLISHER.name}, {PUBLISHER.address}. Pour toute question sur vos
          données : <SupportEmail />.
        </p>
        <p>
          Nous sommes responsables des données de votre compte. Pour les informations que vous
          enregistrez sur vos propres clients, vous restez responsable de traitement et nous
          agissons comme sous-traitant, uniquement pour vous fournir le service.
        </p>
      </Section>

      <Section title="Données enregistrées">
        <List>
          <li>
            <strong>Compte</strong> : adresse email, dates de connexion, entreprises auxquelles
            vous avez accès et rôle dans chacune.
          </li>
          <li>
            <strong>Entreprises</strong> : nom, coordonnées, mentions légales, coordonnées
            bancaires à imprimer sur vos factures, réglages fiscaux.
          </li>
          <li>
            <strong>Activité</strong> : clients (nom, adresse), factures, devis, avoirs, paiements
            enregistrés, cotisations et obligations.
          </li>
          <li>
            <strong>Abonnement</strong> : formule, état et identifiants Stripe. Votre numéro de
            carte est saisi chez Stripe et ne passe jamais par Alizé.
          </li>
          <li>
            <strong>Données techniques</strong> : journaux de nos hébergeurs (adresse IP, page
            demandée, erreurs), pour la sécurité et le dépannage.
          </li>
        </List>
      </Section>

      <Section title="Pourquoi nous les utilisons">
        <List>
          <li>Fournir le service que vous avez demandé (exécution du contrat).</li>
          <li>Gérer votre abonnement et nos obligations comptables (contrat et obligation légale).</li>
          <li>Protéger le service et corriger les erreurs (intérêt légitime).</li>
        </List>
        <p>
          Nous ne vendons pas vos données, ne les utilisons pas pour de la publicité et ne
          les utilisons pas pour entraîner des modèles d&apos;intelligence artificielle.
        </p>
      </Section>

      <Section title="Connecteur pour assistants IA">
        <p>
          Le connecteur est facultatif. Si vous autorisez un assistant comme Claude ou ChatGPT, il
          peut consulter, créer, modifier et supprimer vos données Alizé dans la limite de vos
          droits, lorsque vous le lui demandez.
        </p>
        <List>
          <li>
            Alizé reçoit seulement les demandes faites à ses outils (par exemple le client et les
            lignes d&apos;une facture), pas le reste de votre conversation.
          </li>
          <li>
            Les informations renvoyées à l&apos;assistant sont ensuite traitées par son éditeur
            (Anthropic, OpenAI…), selon ses propres conditions. Elles peuvent inclure des données
            sur vos clients et vos coordonnées bancaires.
          </li>
          <li>
            Vous pouvez retirer l&apos;accès à tout moment dans{" "}
            <Link href="/account/assistants" className={linkClass}>
              Assistants IA
            </Link>
            . Les données déjà transmises restent chez l&apos;éditeur de l&apos;assistant.
          </li>
        </List>
      </Section>

      <Section title="Qui reçoit vos données">
        <List>
          <li>
            <strong>Supabase</strong> : base de données, connexion et envoi des codes de connexion
            par email (serveurs aux États-Unis).
          </li>
          <li>
            <strong>Vercel</strong> : hébergement de l&apos;application (serveurs aux États-Unis).
          </li>
          <li>
            <strong>Stripe</strong> : paiement de l&apos;abonnement.
          </li>
          <li>Les personnes ayant accès à la même entreprise que vous dans Alizé.</li>
          <li>L&apos;éditeur d&apos;un assistant, si vous l&apos;avez connecté.</li>
        </List>
        <p>
          Vos données sont donc transférées aux États-Unis, dans le cadre des garanties prévues par
          les contrats de ces prestataires.
        </p>
      </Section>

      <Section title="Durée de conservation">
        <List>
          <li>
            Les données de votre compte et de vos entreprises sont conservées tant que votre
            compte existe, puis supprimées à votre demande.
          </li>
          <li>
            Les documents relatifs à votre abonnement sont conservés pendant la durée imposée par
            nos obligations comptables.
          </li>
          <li>Les journaux techniques sont conservés pour une durée limitée par nos hébergeurs.</li>
        </List>
        <p>
          Vous devez conserver vos factures pendant la durée légale : téléchargez-les avant de
          demander la suppression de votre compte.
        </p>
      </Section>

      <Section title="Cookies">
        <p>
          Alizé utilise seulement les cookies nécessaires à son fonctionnement : votre session et
          l&apos;entreprise affichée. Il n&apos;y a ni publicité ni mesure d&apos;audience.
        </p>
      </Section>

      <Section title="Vos droits">
        <p>
          Vous pouvez demander l&apos;accès à vos données, leur correction, leur suppression, leur
          copie ou la limitation de leur utilisation, et vous opposer à certains traitements, en
          écrivant à <SupportEmail />. Vous pouvez aussi adresser une réclamation à la{" "}
          <a
            href="https://www.cnil.fr/fr/plaintes"
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            CNIL
          </a>
          .
        </p>
      </Section>
    </>
  );
}
