begin;

create table if not exists public.bitpack_project (
  id text primary key check (id in ('official', 'verification')),
  revision bigint not null default 1,
  mint text check (mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  x_handle text check (x_handle ~ '^[A-Za-z0-9_]{1,15}$'),
  market jsonb check (market is null or (
    mint is not null and jsonb_typeof(market) = 'object'
    and market ? 'baseToken' and market #>> '{baseToken,address}' is not null
    and market #>> '{baseToken,address}' = mint
  ))
);

alter table public.bitpack_project
  add column if not exists mint_published boolean not null default false;

create or replace function public.bitpack_project_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  return new;
end;
$$;
create or replace trigger bump_revision before update on public.bitpack_project
  for each row execute function public.bitpack_project_revision();

alter table public.bitpack_project enable row level security;
revoke all on public.bitpack_project from public, anon, authenticated;
grant select on public.bitpack_project to anon, authenticated;
grant select, insert, update on public.bitpack_project to service_role;
drop policy if exists read_public_config on public.bitpack_project;
create policy read_public_config on public.bitpack_project
  for select to anon, authenticated using (true);

insert into public.bitpack_project (id) values ('official'), ('verification')
  on conflict do nothing;
do $$
begin
  if not exists (select from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public'
      and tablename = 'bitpack_project') then
    alter publication supabase_realtime add table public.bitpack_project;
  end if;
end;
$$;
commit;
