-- Date-only, private countdowns. No changes to existing Worksheet records.
create table public.countdowns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  target_date date not null check (target_date between date '0001-01-01' and date '9999-12-31'),
  show_on_home boolean not null default false,
  created_at timestamptz not null default now()
);

create index countdowns_owner_target_idx on public.countdowns(user_id, target_date, id);
alter table public.countdowns enable row level security;
create policy "Users manage their own countdowns"
  on public.countdowns for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on table public.countdowns from anon, authenticated;
grant select, insert, update, delete on table public.countdowns to authenticated;
