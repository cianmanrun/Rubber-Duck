-- Provision the monitor host with a random 32+ byte URL-safe publisher secret in
-- %LOCALAPPDATA%/BitPack/DistributionStatus/publisher.key (owner-only ACL).
-- As the database operator, bind its SHA-256 digest using a parameterized query:
-- insert into bitpack_internal.status_publisher values (true, $1)
-- on conflict (id) do update set digest = excluded.digest;
begin;
create table if not exists public.bitpack_distribution_status (
  id boolean primary key check (id),
  checked timestamptz not null,
  projects jsonb not null check (jsonb_typeof(projects) = 'object')
);
alter table public.bitpack_distribution_status enable row level security;
revoke all on public.bitpack_distribution_status from public, anon, authenticated;
grant select on public.bitpack_distribution_status to anon, authenticated;
drop policy if exists public_distribution_read on public.bitpack_distribution_status;
create policy public_distribution_read on public.bitpack_distribution_status for select to anon, authenticated using (true);

create schema if not exists bitpack_internal;
create table if not exists bitpack_internal.status_publisher (id boolean primary key check (id), digest bytea not null);
revoke all on bitpack_internal.status_publisher from public, anon, authenticated;
create or replace function public.bitpack_publish_distribution(secret text, observed timestamptz, states jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if secret is null or not exists(select 1 from bitpack_internal.status_publisher where digest = pg_catalog.sha256(pg_catalog.convert_to(secret,'UTF8'))) then
    raise exception 'Invalid publisher' using errcode='42501';
  end if;
  if observed > now() + interval '30 seconds' or observed < now() - interval '10 minutes' or jsonb_typeof(states) <> 'object' then
    raise exception 'Invalid observation';
  end if;
  insert into public.bitpack_distribution_status as s values (true,observed,states)
  on conflict(id) do update set checked=excluded.checked, projects=excluded.projects where s.checked < excluded.checked;
end;
$$;
revoke all on function public.bitpack_publish_distribution(text,timestamptz,jsonb) from public, authenticated;
grant execute on function public.bitpack_publish_distribution(text,timestamptz,jsonb) to anon;
commit;
