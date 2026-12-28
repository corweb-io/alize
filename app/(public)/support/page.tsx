import type { Metadata } from "next";
import Link from "next/link";
import PageHeader from "@/components/layout/page-header";
import { List, Section, SupportEmail, linkClass } from "@/components/public/prose";

export const metadata: Metadata = {
  title: "Support",
  description: "Obtenir de l'aide sur Alizé ou son connecteur pour assistants IA.",
};

export default function SupportPage() {
  return (
    <>
      <PageHeader
        title="Support"
        description="Une question, un problème ou une demande sur vos données ? Écrivez-nous."
      />

      <Section title="Nous contacter">
        <p>
          Par email, en français ou en anglais : <SupportEmail />.
        </p>
        <p>Pour que nous puissions vous répondre plus vite, indiquez :</p>
        <List>
          <li>l&apos;adresse email de votre compte Alizé ;</li>
          <li>ce que vous vouliez faire et le message affiché ;</li>
          <li>l&apos;assistant utilisé, si le problème concerne le connecteur.</li>
        </List>
        <p>
          N&apos;envoyez jamais votre code de connexion, votre mot de passe ni un numéro de
          carte : nous ne vous les demanderons pas.
        </p>
      </Section>

      <Section title="Connecteur pour assistants IA">
        <p>
          L&apos;installation, des exemples de demandes et les problèmes courants sont décrits
          dans le{" "}
          <Link href="/aide/connecteur" className={linkClass}>
            guide du connecteur
          </Link>
          .
        </p>
      </Section>

      <Section title="Signaler un problème de sécurité">
        <p>
          Écrivez à <SupportEmail /> avec «&nbsp;Sécurité&nbsp;» dans l&apos;objet. Si vous
          pensez qu&apos;un assistant a accès à votre compte sans votre accord, déconnectez-le
          d&apos;abord dans{" "}
          <Link href="/account/assistants" className={linkClass}>
            Assistants IA
          </Link>
          .
        </p>
      </Section>
    </>
  );
}
