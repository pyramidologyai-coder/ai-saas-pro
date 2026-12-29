-- 0065 — let the cost log hold replies that have no conversation.
--
-- The dashboard's staff assistant (/api/assistant) calls the paid model but
-- never logged what it cost. It has no row in conversations, because its chat
-- lives in the browser, and ai_decision_log.conversation_id was NOT NULL, so
-- there was nowhere to put the number. The owner's total cost left it out.
--
-- Nullable rather than a made-up conversation: an invented row would show up in
-- the owner's Chats list and in the conversation counts. dashboard_data() sums
-- the log by tenant_id, so it includes these rows with no change.
--
-- Safe to run before or after the code that uses it is deployed, and safe to
-- run twice.

alter table public.ai_decision_log
  alter column conversation_id drop not null;
