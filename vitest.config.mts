import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// `pnpm test` runs against the local Supabase stack; `pnpm test:e2e` also
// starts the built app.
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    setupFiles: ["tests/setup.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // The local Supabase containers are the bottleneck.
    maxWorkers: 2,
    projects: [
      { extends: true, test: { name: "api", include: ["tests/*.test.ts"] } },
      { extends: true, test: { name: "e2e", include: ["tests/e2e/*.test.ts"] } },
    ],
  },
});
