# AI Knowledge Base

This replaces the earlier manual-FAQ preview. It is not deployed to production.

## Isolated test deployment

1. Use a separate Supabase test project. Apply `security/03-knowledge.sql`
   there before deploying. The previous manual-FAQ migration was never applied
   in production; if it was applied elsewhere, do not run this over that schema.
   Write a separate migration to add the new columns and function.
2. Configure a trusted preview with that test project's server-only
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, a unique
   `DASHBOARD_PASSWORD`, a separate random `DASHBOARD_SESSION_SECRET`,
   and the existing `OPENROUTER_API_KEY`. Never put secrets in source or client code.
3. Ask two differently worded versions of a question in a fresh chat. Check
   that the dashboard groups them under one intent, then give short notes,
   generate a draft, review it, save and approve. Ask a third paraphrase.
   Disable the topic and verify the normal AI fallback resumes.
4. Verify anonymous access to `/api/knowledge` is denied, and check normal
   chat, human handoff, login and logout. Apply the migration to production
   only during an approved rollout, before deploying the application.

## Behavior and limits

The server asks OpenRouter to classify a sanitized question against up to 100
candidate intents, prioritizing overlapping words. Different wording can match
the same intent; low-confidence matches become a new pending topic. A broad
category alone never authorizes an answer. Questions with obvious contact data,
URLs, long numbers or credential values are skipped. The model is instructed to
remove personal details from examples. Up to eight examples are retained per
intent. Review and approve generated answers before use; drafts must use only
the admin's short notes. Disabled or unapproved topics do not supply answers.

Classification adds an AI request and may increase cost and latency. If it
fails, normal chat continues without recording a new intent. Larger knowledge
sets need indexed semantic retrieval rather than fetching all topics; this
preview supports up to 2,000 topics. Human handoff takes precedence.

Run `npm test` and `npm run build`. Tests use a mocked database/model and do
not replace an isolated Supabase/OpenRouter integration test.
