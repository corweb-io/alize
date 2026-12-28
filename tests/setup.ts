import { existsSync } from "node:fs";

// Only .env.local: .env may hold production settings.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url)) {
  throw new Error(
    `Tests create and delete users: they only run against a local Supabase stack, not "${url}". Check .env.local.`
  );
}
