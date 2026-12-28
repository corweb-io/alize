import { describe, expect, it } from "vitest";
import { describeRedirect } from "@/lib/assistants";
import { safeNext } from "@/lib/safe-next";
import { computeCpsDeclaration } from "@/lib/finance/cotisations-st-barth";
import type { ActivityType } from "@/lib/finance/types";
import { isFutureDate, todayInStBarth } from "@/lib/utils/dates";
import { isOverdue } from "@/lib/utils/invoice-status";

describe("safeNext", () => {
  it("keeps a path of the app, with its query", () => {
    expect(safeNext("/oauth/consent?authorization_id=a%2Fb")).toBe(
      "/oauth/consent?authorization_id=a%2Fb"
    );
  });

  it.each([
    null,
    "",
    "dashboard",
    "https://evil.test",
    "//evil.test",
    "/\\evil.test",
    "/\t/evil.test",
    "/x/..//evil.test",
    "javascript:alert(1)",
    "/login?next=/b",
  ])("falls back for %j", (next) => {
    expect(safeNext(next)).toBe("/b");
  });
});

describe("describeRedirect", () => {
  it("recognizes assistants by address only", () => {
    expect(describeRedirect("https://claude.ai/api/mcp/auth_callback").assistant).toBe("Claude");
    expect(describeRedirect("https://chatgpt.com/connector/oauth/abc").assistant).toBe("ChatGPT");
  });

  it.each([
    "https://claude.ai.evil.test/cb",
    "https://claude.ai@evil.test/cb",
    "https://claude.ai:8443/cb",
    "http://claude.ai/cb",
    "http://localhost:4000/cb",
    "claude.ai://cb",
    "",
    undefined,
  ])("doesn't recognize %j", (uri) => {
    expect(describeRedirect(uri).assistant).toBeNull();
  });

  it("shows the real host", () => {
    expect(describeRedirect("https://claude.ai@evil.test/cb").label).toBe("evil.test");
    expect(describeRedirect("http://localhost:4000/cb").local).toBe(true);
  });
});

describe("dates", () => {
  it("uses the island's day, which lags UTC in the evening", () => {
    expect(todayInStBarth(new Date("2026-10-01T02:00:00Z"))).toBe("2026-09-30");
    expect(todayInStBarth(new Date("2026-10-01T05:00:00Z"))).toBe("2026-10-01");
  });

  it("makes an invoice overdue once its due day is over on the island", () => {
    const evening = new Date("2026-10-01T02:00:00Z");
    expect(isOverdue("2026-09-30", "sent", evening)).toBe(false);
    expect(isOverdue("2026-09-29", "sent", evening)).toBe(true);
    expect(isOverdue("2026-09-30", "sent", new Date("2026-10-01T05:00:00Z"))).toBe(true);
    expect(isOverdue("2026-09-29", "paid", evening)).toBe(false);
  });

  it("refuses only days after today", () => {
    const now = new Date("2026-10-01T12:00:00Z");
    expect(isFutureDate("2026-10-01", now)).toBe(false);
    expect(isFutureDate("2026-10-02", now)).toBe(true);
  });
});

describe("CPS breakdown", () => {
  it.each<[ActivityType, string]>([
    ["vente_bic", "CA BIC vente de marchandises"],
    ["prestations_bic", "CA BIC prestations de services"],
    ["prestations_bnc", "CA BNC prestations de services"],
    ["location_meublee", "CA location meublée de tourisme"],
  ])("names the turnover of %s", (activity_type, label) => {
    const breakdown = computeCpsDeclaration(1000, {
      activity_type,
      activity_start_date: "2025-01-01",
    });
    expect(breakdown.turnoverLabel).toBe(label);
  });
});
