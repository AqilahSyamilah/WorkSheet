-- Private notebook pages. Canvas data belongs to the same owner-protected row.
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled note' check (char_length(title) between 1 and 120),
  content text not null default '' check (char_length(content) <= 100000),
  next_step text not null default '' check (char_length(next_step) <= 240),
  stickies jsonb not null default '[]' check (jsonb_typeof(stickies) = 'array' and jsonb_array_length(stickies) <= 30),
  nodes jsonb not null default '[]' check (jsonb_typeof(nodes) = 'array' and jsonb_array_length(nodes) <= 60),
  edges jsonb not null default '[]' check (jsonb_typeof(edges) = 'array' and jsonb_array_length(edges) <= 120),
  updated_at timestamptz not null default now()
);
create index notes_owner_updated_idx on public.notes(user_id, updated_at desc);
alter table public.notes enable row level security;
create policy "Users manage their own notes" on public.notes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.notes from anon, authenticated;
grant select, insert, update, delete on public.notes to authenticated;
