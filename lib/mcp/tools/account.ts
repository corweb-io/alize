import { z } from "zod";
import { getCurrentPlan, getUsage } from "@/lib/billing/entitlements";
import type { ToolContext } from "../tool";

export function registerAccountTools({ ctx, define }: ToolContext) {
  define({
    name: "get_subscription",
    title: "Voir l'abonnement",
    description:
      "Formule Alizé actuelle de l'utilisateur, son état, sa date de fin de période et l'utilisation du mois.",
    effect: "read",
    input: z.object({}),
    run: async () => {
      const [plan, usage] = await Promise.all([getCurrentPlan(ctx), getUsage(ctx)]);
      return {
        plan: plan.plan,
        status: plan.status,
        current_period_end: plan.current_period_end,
        cancel_at_period_end: plan.cancel_at_period_end,
        usage: {
          clients: usage.clients,
          invoices_this_month: usage.invoicesThisMonth,
        },
      };
    },
  });
}
