"use client";

import { useState } from "react";
import { toast } from "sonner";
import Button from "@/components/ui/button";

export default function CopyUrl({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Copie impossible", {
        description: "Sélectionnez l'adresse et copiez-la vous-même.",
      });
    }
  };

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <code className="min-w-0 flex-1 select-all break-all rounded-lg border border-teal-900/10 bg-stone-50 px-3 py-2 text-sm text-[#1a454f] dark:border-teal-500/20 dark:bg-stone-800 dark:text-teal-50">
        {url}
      </code>
      <Button type="button" onClick={copy} aria-live="polite">
        {copied ? "Copié" : "Copier"}
      </Button>
    </div>
  );
}
