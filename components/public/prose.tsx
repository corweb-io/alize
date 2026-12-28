import type { ReactNode } from "react";
import Card from "@/components/ui/card";
import { PUBLISHER } from "@/lib/publisher";

export const linkClass = "font-medium text-teal-800 hover:underline dark:text-teal-300";

/** A titled block of text on a public page. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card title={title} accent={false}>
      <div className="space-y-3 text-sm leading-relaxed text-stone-600 dark:text-stone-300">
        {children}
      </div>
    </Card>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5">{children}</ul>;
}

export function SupportEmail() {
  return (
    <a href={`mailto:${PUBLISHER.supportEmail}`} className={linkClass}>
      {PUBLISHER.supportEmail}
    </a>
  );
}
