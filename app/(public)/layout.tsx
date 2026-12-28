import Link from "next/link";
import type { ReactNode } from "react";
import { PUBLIC_PAGES } from "@/lib/public-pages";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="app-shell-bg min-h-dvh">
      <div className="mx-auto flex min-h-dvh max-w-3xl flex-col px-5 py-6 sm:px-8 sm:py-10">
        <header className="mb-8 flex items-center justify-between gap-4">
          <Link href="/" className="text-lg font-semibold tracking-tight text-[#1a454f] dark:text-teal-50">
            Alizé
          </Link>
          <Link
            href="/b"
            className="text-sm font-medium text-teal-800 hover:underline dark:text-teal-300"
          >
            Accéder à mon espace
          </Link>
        </header>

        <main className="flex-1 space-y-6">{children}</main>

        <footer className="mt-10 border-t border-teal-900/10 pt-5 dark:border-teal-500/15">
          <nav aria-label="Informations" className="flex flex-wrap gap-x-5 gap-y-2">
            {PUBLIC_PAGES.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className="text-xs text-stone-500 hover:text-teal-900 hover:underline dark:text-stone-400 dark:hover:text-teal-200"
              >
                {label}
              </Link>
            ))}
          </nav>
        </footer>
      </div>
    </div>
  );
}
