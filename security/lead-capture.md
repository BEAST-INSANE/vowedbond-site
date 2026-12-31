# Visitor contact sharing and support alerts

- The visitor can voluntarily share an email address or international phone
  number for follow-up on the current request. Consent is required. They can
  replace or remove those details from the same secure chat session.
- The server stores a versioned contact event in the existing private
  `chats` table. The event is scoped to the signed visitor session; it is not
  included in AI prompts, public FAQ learning, or visitor reply responses.
  Deleting a conversation in the dashboard also deletes its contact event.
- The authenticated Leads page shows shared contact details and has a
  **Contact shared** filter. The conversation panel offers email/phone links
  for the support operator to open deliberately.
- The dashboard bell lists conversations currently waiting for a human and
  opens the selected conversation. Answered requests disappear from that list;
  a new visitor message after handoff puts the conversation back in the queue.
  These are in-dashboard alerts while the dashboard is open, not email, SMS, or
  background push notifications.
- No new database migration or external notification provider is required.
  Run `npm test` and `npm run build` for the mocked end-to-end and security checks.
  Production verification still requires an authenticated dashboard session.
