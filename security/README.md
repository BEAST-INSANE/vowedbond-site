# Dashboard security rollout

This change is **not ready to merge until the production configuration is set**.
It changes the server to require signed HttpOnly sessions and a server-only
Supabase key. The old public chat IDs cannot prove ownership, so visitors with
legacy IDs start a new secure conversation; existing database records remain.

## Before merging

1. In the correct Supabase project, review `01-prepare.sql`, then run it in the
   SQL editor. It creates the private, atomic rate-limit table and function.
   It does not change access to the existing chats.
2. In the Vowed Bond Vercel project's **Environment Variables**, set these
   **Production** variables (keep values secret and never put them in Git):
   - `DASHBOARD_PASSWORD`: rotate the password previously shared in chat.
     Use a unique, random password, at least 12 characters (prefer 20+).
   - `DASHBOARD_SESSION_SECRET`: a separate random secret, at least 32 bytes.
     For example, generate 48 random bytes with a password manager or
     `openssl rand -base64 48`. Do not reuse the dashboard password.
   - `SUPABASE_SERVICE_ROLE_KEY`: the server-only service_role key for this
     Supabase project. Never prefix it with `VITE_` or use it in browser code.
   - Keep the existing `SUPABASE_URL` and `OPENROUTER_API_KEY` configured.
   Use a separate test Supabase project and separate secrets for Preview if
   testing a preview. Do not give untrusted previews production credentials.
3. Merge and deploy. The login and chat endpoints fail closed if setup is
   missing. Verify login, a visitor message, human handoff, admin reply, logout,
   and that an unauthenticated request to `/api/chats` returns 401.
4. **After the new deployment works**, review `02-lock-chats.sql` and run it
   in Supabase. It removes direct table access for anon/authenticated roles.
   Check other integrations and existing database functions first: any client
   relying on direct access to `public.chats` will stop working. Grant only
   narrowly scoped access if another integration needs it. Do not run this
   against the old deployment, which still uses the anon key.
5. Verify the same flows again and review existing Supabase policies/functions
   for other paths to the chat data. No production database changes or secret
   values are included in this repository.

## Notes

- Sessions are signed, HttpOnly, SameSite=Strict and Secure in production.
  Admin sessions expire after one hour; visitor sessions after 30 days.
  Changing the password invalidates existing admin sessions. Changing the
  session secret invalidates all sessions.
- Mutating routes require a same-origin request. Private dashboard APIs require
  an admin session; visitor endpoints use a separate signed session.
- Rate limits are enforced atomically in Supabase. Configure a Vercel Firewall
  rule as additional protection against distributed traffic if available.
- `npm run test:security` runs offline tests with a mocked database. These do
  not replace the live Supabase and Vercel verification above.
