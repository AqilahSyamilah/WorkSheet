-- Save the complete daily editor atomically. SECURITY INVOKER preserves RLS.
create function public.save_daily_log(
  p_work_date date,
  p_updates jsonb,
  p_prioritise text[] default '{}',
  p_next_steps text[] default '{}',
  p_create boolean default false
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  sheet_id uuid;
  entry jsonb;
begin
  if owner_id is null then raise exception 'Sign in before saving a log.'; end if;
  if jsonb_typeof(p_updates) is distinct from 'array' or jsonb_array_length(p_updates) = 0 then
    raise exception 'Add a work update before saving the log.';
  end if;
  insert into public.worksheets(user_id, work_date) values (owner_id, p_work_date)
    on conflict (user_id, work_date) do nothing;
  select id into strict sheet_id from public.worksheets
    where user_id = owner_id and work_date = p_work_date for update;
  if p_create and exists (select 1 from public.work_logs where worksheet_id = sheet_id) then
    raise exception 'A log already exists for this date. Open the saved log to edit it.';
  end if;
  delete from public.work_logs where worksheet_id = sheet_id;
  for entry in select value from jsonb_array_elements(p_updates) loop
    insert into public.work_logs(worksheet_id, user_id, project_id, content)
      values (sheet_id, owner_id, nullif(entry->>'project_id', '')::uuid, btrim(entry->>'content'));
  end loop;
  delete from public.worksheet_items where worksheet_id = sheet_id;
  insert into public.worksheet_items(worksheet_id, user_id, kind, content)
    select sheet_id, owner_id, 'prioritise', btrim(value) from unnest(p_prioritise) as value where btrim(value) <> '';
  insert into public.worksheet_items(worksheet_id, user_id, kind, content)
    select sheet_id, owner_id, 'next_step', btrim(value) from unnest(p_next_steps) as value where btrim(value) <> '';
  return sheet_id;
end;
$$;
revoke all on function public.save_daily_log(date, jsonb, text[], text[], boolean) from public, anon;
grant execute on function public.save_daily_log(date, jsonb, text[], text[], boolean) to authenticated;
