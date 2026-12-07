create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  color text not null default '#385b70' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  constraint projects_id_user_id_key unique (id, user_id)
);

create unique index projects_user_name_unique
  on public.projects (user_id, lower(name));

create table public.worksheets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  work_date date not null,
  created_at timestamptz not null default now(),
  constraint worksheets_user_date_unique unique (user_id, work_date),
  constraint worksheets_id_user_id_key unique (id, user_id)
);

create table public.work_logs (
  id uuid primary key default gen_random_uuid(),
  worksheet_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  project_id uuid,
  content text not null check (length(btrim(content)) between 1 and 4000),
  created_at timestamptz not null default now(),
  constraint work_logs_worksheet_owner_fk
    foreign key (worksheet_id, user_id)
    references public.worksheets (id, user_id) on delete cascade,
  constraint work_logs_project_owner_fk
    foreign key (project_id, user_id)
    references public.projects (id, user_id) on delete set null (project_id)
);

create table public.worksheet_items (
  id uuid primary key default gen_random_uuid(),
  worksheet_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('prioritise', 'next_step')),
  content text not null check (length(btrim(content)) between 1 and 1000),
  created_at timestamptz not null default now(),
  constraint worksheet_items_worksheet_owner_fk
    foreign key (worksheet_id, user_id)
    references public.worksheets (id, user_id) on delete cascade
);

create index worksheets_user_date_idx
  on public.worksheets (user_id, work_date desc);
create index work_logs_worksheet_idx
  on public.work_logs (worksheet_id);
create index work_logs_project_idx
  on public.work_logs (project_id);
create index worksheet_items_worksheet_kind_idx
  on public.worksheet_items (worksheet_id, kind);

alter table public.projects enable row level security;
alter table public.worksheets enable row level security;
alter table public.work_logs enable row level security;
alter table public.worksheet_items enable row level security;

create policy "Users manage their own projects"
  on public.projects for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users manage their own worksheets"
  on public.worksheets for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users manage their own work logs"
  on public.work_logs for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.worksheets
      where worksheets.id = work_logs.worksheet_id
        and worksheets.user_id = (select auth.uid())
    )
    and (
      project_id is null
      or exists (
        select 1 from public.projects
        where projects.id = work_logs.project_id
          and projects.user_id = (select auth.uid())
      )
    )
  );

create policy "Users manage their own worksheet items"
  on public.worksheet_items for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.worksheets
      where worksheets.id = worksheet_items.worksheet_id
        and worksheets.user_id = (select auth.uid())
    )
  );
