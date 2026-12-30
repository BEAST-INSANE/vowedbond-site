-- Run in the Supabase SQL editor before deploying the new server code.
-- This adds rate limiting without changing access to existing chats.
create table if not exists public.vb_rate_limits (
  bucket text primary key,
  hits integer not null,
  reset_at timestamptz not null
);
create index if not exists vb_rate_limits_reset_at_idx on public.vb_rate_limits(reset_at);
alter table public.vb_rate_limits enable row level security;
revoke all on public.vb_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.vb_rate_limits to service_role;

create or replace function public.vb_consume_rate_limit(p_bucket text, p_limit integer, p_seconds integer)
returns boolean
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare n integer;
begin
  if p_bucket !~ '^[a-f0-9]{64}$' or p_limit < 1 or p_limit > 1000
     or p_seconds < 1 or p_seconds > 86400 then
    raise exception 'Invalid rate limit';
  end if;
  insert into public.vb_rate_limits as r (bucket, hits, reset_at)
  values (p_bucket, 1, now() + make_interval(secs => p_seconds))
  on conflict (bucket) do update set
    hits = case when r.reset_at <= now() then 1 else least(r.hits + 1, 1000000) end,
    reset_at = case when r.reset_at <= now() then now() + make_interval(secs => p_seconds) else r.reset_at end
  returning hits into n;
  if random() < 0.01 then
    delete from public.vb_rate_limits where reset_at < now() - interval '1 day';
  end if;
  return n <= p_limit;
end;
$$;
revoke all on function public.vb_consume_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.vb_consume_rate_limit(text, integer, integer) to service_role;

notify pgrst, 'reload schema';
