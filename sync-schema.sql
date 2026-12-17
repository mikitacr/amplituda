begin;

create table if not exists public.amplituda_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  revision integer not null default 1 check (revision > 0),
  snapshot jsonb not null,
  constraint amplituda_snapshot_shape check ((
    jsonb_typeof(snapshot) = 'object'
    and jsonb_typeof(snapshot -> 'plans') = 'array'
    and jsonb_typeof(snapshot -> 'logs') = 'object'
    and jsonb_typeof(snapshot -> 'tests') = 'array'
    and pg_column_size(snapshot) < 5242880
  ) is true)
);

alter table public.amplituda_accounts enable row level security;
revoke all on table public.amplituda_accounts from public, anon, authenticated;
grant select, insert, update on table public.amplituda_accounts to authenticated;

drop policy if exists amplituda_select_own on public.amplituda_accounts;
create policy amplituda_select_own on public.amplituda_accounts
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists amplituda_insert_own on public.amplituda_accounts;
create policy amplituda_insert_own on public.amplituda_accounts
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists amplituda_update_own on public.amplituda_accounts;
create policy amplituda_update_own on public.amplituda_accounts
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

commit;
