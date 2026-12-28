import type { Metadata } from "next";
import Link from "next/link";
import PageHeader from "@/components/layout/page-header";
import { List, Section, SupportEmail, linkClass } from "@/components/public/prose";
import { LEGAL_UPDATED_ON, PUBLISHER } from "@/lib/publisher";

export const metadata: Metadata = {
  title: "Conditions d'utilisation et mentions légales",
  description: "Conditions d'utilisation d'Alizé, éditeur et hébergeurs.",
};

export default function TermsPage() {
  return (
    <>
      <PageHeader
        title="Conditions d'utilisation et mentions légales"
        description={`Dernière mise à jour : ${LEGAL_UPDATED_ON}`}
      />

      <Section title="Éditeur et hébergeurs">
        <List>
          <li>
            <strong>Éditeur</strong> : {PUBLISHER.name}, {PUBLISHER.legalForm},{" "}
            {PUBLISHER.address}. SIRET {PUBLISHER.siret}, RCS {PUBLISHER.rcs}.
          </li>
          <li>
            <strong>Directeur de la publication</strong> : Mathis Lefranc.
          </li>
          <li>
            <strong>Contact</strong> : <SupportEmail />.
          </li>
          <li>
            <strong>Hébergeurs</strong> : Vercel Inc. (application) et Supabase, Inc. (base de
            données), États-Unis.
          </li>
        </List>
      </Section>

      <Section title="Le service">
        <p>
          Alizé permet aux entrepreneurs de Saint-Barthélemy de créer des factures et des devis,
          de suivre leurs paiements et d&apos;estimer leurs cotisations et obligations. En créant
          un compte, vous acceptez ces conditions.
        </p>
        <p>
          Alizé n&apos;envoie pas vos factures, n&apos;effectue aucun paiement ni virement et ne
          déclare rien à la CPS ou à une administration à votre place.
        </p>
      </Section>

      <Section title="Votre compte et vos responsabilités">
        <List>
          <li>Vous protégez l&apos;accès à votre adresse email et à votre compte.</li>
          <li>
            Vous vérifiez l&apos;exactitude de vos documents, de leurs mentions légales et de vos
            déclarations. Les calculs d&apos;Alizé sont des estimations et ne remplacent pas les
            conseils d&apos;un expert-comptable.
          </li>
          <li>Vous conservez une copie de vos factures pendant la durée légale.</li>
          <li>
            Vous n&apos;utilisez pas le service pour établir de faux documents, accéder aux données
            d&apos;autrui ou perturber son fonctionnement.
          </li>
        </List>
      </Section>

      <Section title="Connecteur pour assistants IA">
        <p>
          Si vous connectez un assistant, il agit avec vos droits et en votre nom. Les assistants
          peuvent se tromper : relisez ce qu&apos;ils proposent avant de confirmer. Leur
          utilisation est aussi soumise aux conditions de leur éditeur, qui est indépendant
          d&apos;Alizé.
        </p>
      </Section>

      <Section title="Abonnement">
        <p>
          La formule gratuite et la formule Pro sont décrites dans votre espace. L&apos;abonnement
          Pro est facultatif, payé par Stripe, renouvelé automatiquement et résiliable à tout
          moment depuis la page Abonnement ; il reste actif jusqu&apos;à la fin de la période
          payée.
        </p>
      </Section>

      <Section title="Vos données">
        <p>
          Vos données vous appartiennent. Leur utilisation est décrite dans la{" "}
          <Link href="/confidentialite" className={linkClass}>
            politique de confidentialité
          </Link>
          .
        </p>
      </Section>

      <Section title="Disponibilité et responsabilité">
        <p>
          Nous faisons notre possible pour que le service soit disponible et exact, sans pouvoir
          garantir une absence totale d&apos;interruption ou d&apos;erreur. Dans les limites
          permises par la loi, nous ne répondons pas des conséquences d&apos;informations
          inexactes saisies par vous ou par un assistant que vous avez connecté.
        </p>
      </Section>

      <Section title="Fin du compte, évolution et droit applicable">
        <p>
          Vous pouvez demander la suppression de votre compte à tout moment à <SupportEmail />. Nous
          pouvons suspendre un compte utilisé en violation de ces conditions.
        </p>
        <p>
          Si ces conditions changent de façon importante, nous vous en informerons avant leur
          entrée en vigueur. Elles sont soumises au droit français.
        </p>
      </Section>
    </>
  );
}
