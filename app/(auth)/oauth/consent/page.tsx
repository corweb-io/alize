import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import AuthShell from "@/components/auth/auth-shell";
import Button from "@/components/ui/button";
import { describeRedirect } from "@/lib/assistants";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Autoriser un assistant",
  description: "Autoriser un assistant à accéder à votre compte Alizé.",
};

const ACCESS = [
  "Consulter vos entreprises, clients, factures, devis et cotisations",
  "Créer, modifier et supprimer ces données, dans la limite de vos droits",
  "Voir votre adresse email et votre formule d'abonnement",
];

/** The text scrolls on small screens; the actions stay visible below it. */
function ConsentCard({
  title,
  actions,
  children,
}: {
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <AuthShell>
      <div className="flex max-h-[calc(100dvh-10rem)] flex-col overflow-hidden rounded-2xl border border-white/80 bg-white/90 shadow-2xl shadow-teal-900/8 ring-1 ring-teal-900/5 backdrop-blur-md dark:border-stone-700/80 dark:bg-stone-900/90 dark:shadow-none dark:ring-teal-500/10 lg:max-h-[calc(100dvh-3rem)]">
        <div className="h-1.5 shrink-0 bg-gradient-to-r from-[#d4846a] via-teal-600 to-[#1a454f]" />
        <div className="min-h-0 space-y-5 overflow-y-auto p-6 sm:p-7">
          <h2 className="text-2xl font-semibold tracking-tight text-[#1a454f] dark:text-teal-50">
            {title}
          </h2>
          {children}
        </div>
        {actions && (
          <div className="shrink-0 border-t border-stone-200/70 px-6 py-4 dark:border-stone-700/70 sm:px-7">
            {actions}
          </div>
        )}
      </div>
    </AuthShell>
  );
}

function ExpiredRequest() {
  return (
    <ConsentCard title="Demande expirée">
      <p className="text-sm leading-relaxed text-stone-500 dark:text-stone-400">
        Cette demande de connexion n&apos;est plus valable, ou a été ouverte avec
        un autre compte. Relancez la connexion depuis votre assistant.
      </p>
      <Link
        href="/b"
        className="block text-sm font-medium text-teal-800 hover:underline dark:text-teal-300"
      >
        Retour à Alizé
      </Link>
    </ConsentCard>
  );
}

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string | string[] }>;
}) {
  const { authorization_id: authorizationId } = await searchParams;
  if (typeof authorizationId !== "string") return <ExpiredRequest />;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error || !data) return <ExpiredRequest />;
  // The user already approved this app: nothing left to decide.
  if (!data.client && data.redirect_url) redirect(data.redirect_url);

  const target = describeRedirect((data as { redirect_uri?: string }).redirect_uri);
  const name = target.assistant ?? data.client.name ?? "Une application";

  return (
    <ConsentCard
      title={`Connecter ${name} à Alizé\u00a0?`}
      actions={
        <form action="/oauth/consent/decision" method="post" className="flex gap-3">
          <input type="hidden" name="authorization_id" value={authorizationId} />
          <Button
            type="submit"
            name="decision"
            value="deny"
            variant="secondary"
            className="flex-1 py-2.5"
          >
            Refuser
          </Button>
          <Button type="submit" name="decision" value="approve" className="flex-1 py-2.5">
            Autoriser
          </Button>
        </form>
      }
    >
      <p className="text-sm leading-relaxed text-stone-500 dark:text-stone-400">
        Compte{" "}
        <span className="font-medium text-stone-700 dark:text-stone-200">{data.user.email}</span>.
        L&apos;accès sera transmis à{" "}
        <span className="break-all font-medium text-stone-700 dark:text-stone-200">
          {target.label}
        </span>
        .
      </p>

      {!target.assistant && (
        <div
          role="alert"
          className="rounded-lg bg-amber-50 px-3.5 py-3 text-sm leading-relaxed text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900/50"
        >
          Alizé ne reconnaît pas cette application et son nom n&apos;est pas
          vérifié. N&apos;autorisez que si vous venez vous-même de lancer cette
          connexion.
        </div>
      )}

      <div>
        <p className="text-sm font-medium text-stone-700 dark:text-stone-200">
          L&apos;assistant pourra, en votre nom&nbsp;:
        </p>
        <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-stone-600 dark:text-stone-400">
          {ACCESS.map((item) => (
            <li key={item} className="flex gap-2">
              <span aria-hidden className="text-teal-700 dark:text-teal-400">
                ✓
              </span>
              {item}
            </li>
          ))}
        </ul>
      </div>

      <p className="text-xs leading-relaxed text-stone-400 dark:text-stone-500">
        Vous pourrez retirer cet accès à tout moment dans «&nbsp;Assistants IA&nbsp;».
      </p>
    </ConsentCard>
  );
}
