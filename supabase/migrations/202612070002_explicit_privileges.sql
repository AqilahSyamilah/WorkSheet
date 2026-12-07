-- Keep API privileges minimal even if project default privileges change.
revoke all on public.projects, public.worksheets, public.work_logs, public.worksheet_items from anon;
revoke all on public.projects, public.worksheets, public.work_logs, public.worksheet_items from authenticated;
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.projects, public.worksheets, public.work_logs, public.worksheet_items to authenticated;

-- Owner indexes also support the explicit user_id filters on child records.
create index work_logs_user_idx on public.work_logs (user_id);
create index worksheet_items_user_idx on public.worksheet_items (user_id);
