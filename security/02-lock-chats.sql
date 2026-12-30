-- Run AFTER deploying and verifying the server-only service-role integration.
-- This removes direct table access for anon/authenticated clients. Review any
-- other integrations using public.chats first; they will need their own policies.
begin;
alter table public.chats enable row level security;
revoke all on public.chats from public, anon, authenticated;
grant select, insert, update, delete on public.chats to service_role;
do $$
declare seq text;
begin
  seq := pg_get_serial_sequence('public.chats', 'id');
  if seq is not null then
    execute format('grant usage, select on sequence %s to service_role', seq);
  end if;
end;
$$;
commit;
