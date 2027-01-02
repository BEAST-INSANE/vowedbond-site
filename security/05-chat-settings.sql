-- Additive, server-only settings for Vowed Bond. Apply before deploying.
begin;
create table if not exists public.vb_chat_settings (
  id text primary key check (id = 'default'),
  settings jsonb not null check (jsonb_typeof(settings) = 'object'),
  revision integer not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);
alter table public.vb_chat_settings enable row level security;
revoke all on public.vb_chat_settings from public, anon, authenticated;
grant select, insert, update on public.vb_chat_settings to service_role;
insert into public.vb_chat_settings(id, settings)
values ('default', '{"businessName":"Vowed Bond","greetingMessage":"Hello {name}! 👋 How can I help you today?","themeColor":"#10b981","collectEmails":true,"collectPhones":true,"humanHandoff":true,"autoLearnFAQ":true}'::jsonb)
on conflict (id) do nothing;
notify pgrst, 'reload schema';
commit;
