-- Apply to a separate test Supabase project before deploying this feature.
-- This replaces the unshipped manual-FAQ preview migration.
begin;
create table if not exists public.vb_knowledge (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(btrim(question)) between 1 and 500),
  category text not null default 'General' check (char_length(btrim(category)) between 1 and 60),
  notes text not null default '' check (char_length(notes) <= 2000),
  answer text not null default '' check (char_length(answer) <= 2000),
  status text not null default 'pending' check (status in ('pending','approved','disabled')),
  examples text[] not null default '{}',
  seen_count integer not null default 0 check (seen_count >= 0),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'approved' or char_length(btrim(answer)) > 0)
);
create unique index if not exists vb_knowledge_question_unique on public.vb_knowledge (lower(btrim(question)));
create index if not exists vb_knowledge_status_updated_idx on public.vb_knowledge (status, updated_at desc);
alter table public.vb_knowledge enable row level security;
revoke all on public.vb_knowledge from public, anon, authenticated;
grant select, insert, update, delete on public.vb_knowledge to service_role;

-- Serialize the short write, not the model call. The service role is the only
-- caller. Keep at most eight sanitized examples per intent.
create or replace function public.vb_observe_knowledge(
  p_example text, p_match_id uuid, p_question text, p_category text
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
  v_row public.vb_knowledge%rowtype;
  v_key text := lower(regexp_replace(btrim(p_example), '[[:space:]]+', ' ', 'g'));
begin
  if p_example is null or char_length(btrim(p_example)) not between 1 and 500
     or p_question is null or char_length(btrim(p_question)) not between 1 and 500
     or p_category is null or char_length(btrim(p_category)) not between 1 and 60 then
    raise exception 'Invalid knowledge observation';
  end if;
  perform pg_advisory_xact_lock(712903541::bigint);
  select k.id into v_id from public.vb_knowledge k
   where lower(regexp_replace(btrim(k.question), '[[:space:]]+', ' ', 'g')) = v_key
      or exists (select 1 from unnest(k.examples) e
        where lower(regexp_replace(btrim(e), '[[:space:]]+', ' ', 'g')) = v_key)
   order by k.created_at limit 1;
  if v_id is null and p_match_id is not null then
    select id into v_id from public.vb_knowledge where id = p_match_id;
  end if;
  if v_id is null then
    select id into v_id from public.vb_knowledge
     where lower(btrim(question)) = lower(btrim(p_question)) limit 1;
  end if;
  if v_id is null then
    insert into public.vb_knowledge(question, category, examples, seen_count, last_seen_at)
    values (btrim(p_question), btrim(p_category), array[btrim(p_example)], 1, now())
    returning * into v_row;
  else
    update public.vb_knowledge k set
      seen_count = least(k.seen_count + 1, 2147483646),
      last_seen_at = now(),
      examples = case when cardinality(k.examples) < 8 and not exists (
        select 1 from unnest(k.examples) e where lower(btrim(e)) = lower(btrim(p_example))
      ) then array_append(k.examples, btrim(p_example)) else k.examples end
    where k.id = v_id returning * into v_row;
  end if;
  return jsonb_build_object('id', v_row.id, 'status', v_row.status,
    'answer', case when v_row.status = 'approved' then v_row.answer else null end);
end;
$$;
revoke all on function public.vb_observe_knowledge(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.vb_observe_knowledge(text, uuid, text, text) to service_role;
notify pgrst, 'reload schema';
commit;
