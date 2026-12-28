# MCP connector

Lets any Alizé user connect Claude, ChatGPT or another MCP client to their account and do there what they can do in the app. Available on every plan.

- Endpoint: `https://<app>/mcp` (Streamable HTTP, stateless; serves both the 2026-07-28 and the older 2025 protocol)
- Users find the address and instructions on **Assistants IA** (`/account/assistants`), where they can also disconnect an assistant.

## How it works

1. The assistant calls `/mcp`, gets a `401` pointing to `/.well-known/oauth-protected-resource/mcp`, and learns that Supabase Auth signs users in.
2. It registers itself with Supabase Auth and opens the browser. The user signs in with their usual email code, then approves on `/oauth/consent`.
3. Supabase Auth issues a one-hour access token and a refresh token. On every request, `lib/mcp/auth.ts` checks the token with Supabase Auth.
4. Tools call `lib/services` with a Supabase client carrying the user's token, so Row Level Security applies. The service role is never used.

Tools live in `lib/mcp/tools`. Each declares its effect (`read`, `add` or `change`), which becomes the MCP annotations assistants use to ask for confirmation. `tests/isolation.test.ts` fails when a tool isn't covered by the cross-user and read-only checks.

## Security notes

- Only tokens issued to an app the user approved are accepted; the app's own browser sessions are refused.
- Disconnecting an assistant takes effect immediately on `/mcp`. The access token it already holds still works on Supabase's REST API until it expires (one hour at most), with the user's own rights.
- Supabase doesn't bind tokens to the MCP address (no audience). An approved app can therefore call the REST API directly. RLS and the database triggers still apply, but not the rules that only exist in `lib/services`. The consent page warns about apps it doesn't recognize for this reason.
- An app chooses its own name when it registers. The consent page trusts only the redirect address (`lib/assistants.ts`).

## Local development

The OAuth server is enabled in `supabase/config.toml`. The Auth image bundled with older Supabase CLIs lets an app's token change the user's password, so pin the version production runs:

```bash
echo v2.200.0 > supabase/.temp/gotrue-version   # Git-ignored
npx supabase stop && npx supabase start
```

Then try it with the app running on port 3000:

```bash
npx @modelcontextprotocol/inspector   # URL: http://127.0.0.1:3000/mcp
```

Claude and ChatGPT connect from their servers, so they need a public address.

## Going live

In this order. Each step leaves the live app working.

1. **Apply the migration**: `npx supabase db push --dry-run`, then `npx supabase db push`. It only adds the function `update_invoice_document`. The new code needs it to edit invoices and quotes.
2. **Check the settings**: in the Supabase dashboard, Authentication → URL Configuration, the Site URL must be `https://alize.corweb.io` (users are sent to Site URL + authorization path to approve).
3. **Deploy**: merge to `main`. Assistants can't connect yet; **Assistants IA** says the list is unavailable.
4. **Turn on the OAuth server**: Authentication → OAuth Server. Enable it, set the authorization path to `/oauth/consent` and allow dynamic registration. Don't use `supabase config push`: `config.toml` holds local settings.
5. **Check**: `https://alize.corweb.io/.well-known/oauth-protected-resource/mcp` shows `"resource": "https://alize.corweb.io/mcp"`. Then add the connector in Claude and in ChatGPT, list the businesses, and disconnect it from **Assistants IA**.

To switch the connector off, disable the OAuth server: no new assistant can connect or renew its access.

Optional: move the project to asymmetric JWT signing keys (Authentication → JWT Signing Keys). The connector doesn't need them.

## Listing in the assistants' directories

List it as **Alizé** everywhere: OpenAI refuses names ending in "MCP".

| What they ask for | Where it is |
| --- | --- |
| Documentation | `/aide/connecteur` |
| Support | `/support` |
| Privacy policy | `/confidentialite` |
| Terms | `/conditions` |

The publisher's details and the support address come from `lib/publisher.ts`. Update `LEGAL_UPDATED_ON` there when the text of the privacy policy or terms changes.

- **Domain check (OpenAI)**: set `OPENAI_APPS_CHALLENGE` in Vercel to the token from the plugins dashboard and redeploy. It is served at `/.well-known/openai-apps-challenge`.
- **Reviewer account**: OpenAI refuses accounts that need an emailed code. In the Supabase dashboard, Authentication → Users, add a user with a strong password and "Auto confirm". Sign in with "Utiliser un mot de passe", create a fictitious business and add sample clients, invoices and quotes. Give the password only in OpenAI's review form, and delete the user when it is no longer needed.
- **Tool texts**: describe what a tool does, never what the assistant should do, and never promote a paid plan or link to checkout. The guidance for the assistant belongs in the server instructions (`lib/mcp/server.ts`). `tests/connection.test.ts` and `tests/businesses.test.ts` check this.
