-- Optional, first-party aggregate page-load counts. No visitor IDs or URLs.
-- Apply to the production project before enabling site analytics.
begin;
create table if not exists public.vb_site_daily (
  day date not null,
  page text not null check (page in ('home', 'demo-mobile', 'demo-desktop')),
  views bigint not null default 0 check (views >= 0),
  primary key (day, page)
);
alter table public.vb_site_daily enable row level security;
revoke all on public.vb_site_daily from public, anon, authenticated;
grant select, insert, update, delete on public.vb_site_daily to service_role;

create or replace function public.vb_record_site_view(p_page text)
returns void
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if p_page is null or p_page not in ('home', 'demo-mobile', 'demo-desktop') then
    raise exception 'Invalid page';
  end if;
  insert into public.vb_site_daily as d (day, page, views)
  values ((now() at time zone 'UTC')::date, p_page, 1)
  on conflict (day, page) do update set views = d.views + 1;
end;
$$;
revoke all on function public.vb_record_site_view(text) from public, anon, authenticated;
grant execute on function public.vb_record_site_view(text) to service_role;
notify pgrst, 'reload schema';
commit;
