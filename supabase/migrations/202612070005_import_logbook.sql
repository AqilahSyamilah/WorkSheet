-- Append-only import under the caller's existing RLS. No new data tables.
create function public.import_logbook(p_rows jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  entry jsonb; position integer; csv_row integer; sheet_id uuid;
  day date; project uuid; body text; priority text; next_item text;
  added integer := 0; skipped integer := 0; rejected integer := 0;
  row_added integer; row_skipped integer; rejections jsonb := '[]'::jsonb;
begin
  if owner_id is null then raise exception 'Sign in before importing a logbook.'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Expected mapped rows.'; end if;
  if jsonb_array_length(p_rows) not between 1 and 1000 then raise exception 'Import 1 to 1000 rows at a time.'; end if;
  -- Concurrent re-imports by the same account cannot both insert a duplicate.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text, 44729));
  for entry, position in select value, ordinality::integer from jsonb_array_elements(p_rows) with ordinality order by value->>'date', ordinality loop
    csv_row := position + 1; row_added := 0; row_skipped := 0;
    begin
      if jsonb_typeof(entry) is distinct from 'object' or jsonb_typeof(entry->'row_number') is distinct from 'number' then raise exception 'Invalid mapped CSV row.'; end if;
      csv_row := (entry->>'row_number')::integer;
      if csv_row not between 1 and 1000000 then raise exception 'Invalid CSV row number.'; end if;
      if jsonb_typeof(entry->'date') is distinct from 'string' or (entry->>'date' ~ '^\d{4}-\d{2}-\d{2}$') is distinct from true then raise exception 'Invalid calendar date.'; end if;
      day := (entry->>'date')::date;
      if day not between date '0001-01-01' and date '9999-12-31' or to_char(day,'YYYY-MM-DD') <> entry->>'date' then raise exception 'Invalid calendar date.'; end if;
      if jsonb_typeof(entry->'content') is distinct from 'string' or jsonb_typeof(entry->'prioritise') is distinct from 'string' or jsonb_typeof(entry->'next_step') is distinct from 'string' then raise exception 'Mapped entries must be text.'; end if;
      body := entry->>'content'; priority := entry->>'prioritise'; next_item := entry->>'next_step';
      if length(btrim(body, E' \t\r\n')) = 0 or length(body) > 4000 or length(priority) > 1000 or length(next_item) > 1000 then raise exception 'Empty or overlong mapped entry.'; end if;
      project := nullif(entry->>'project_id','')::uuid;
      if project is not null and not exists(select 1 from public.projects where id = project and user_id = owner_id) then raise exception 'Project does not belong to this account.'; end if;
      insert into public.worksheets(user_id,work_date) values(owner_id,day) on conflict(user_id,work_date) do nothing;
      select id into strict sheet_id from public.worksheets where user_id=owner_id and work_date=day for update;
      if exists(select 1 from public.work_logs where user_id=owner_id and worksheet_id=sheet_id and project_id is not distinct from project and content=body) then row_skipped := row_skipped+1;
      else insert into public.work_logs(user_id,worksheet_id,project_id,content) values(owner_id,sheet_id,project,body); row_added := row_added+1; end if;
      if length(btrim(priority, E' \t\r\n')) > 0 then
        if exists(select 1 from public.worksheet_items where user_id=owner_id and worksheet_id=sheet_id and kind='prioritise' and content=priority) then row_skipped := row_skipped+1;
        else insert into public.worksheet_items(user_id,worksheet_id,kind,content) values(owner_id,sheet_id,'prioritise',priority); row_added := row_added+1; end if;
      end if;
      if length(btrim(next_item, E' \t\r\n')) > 0 then
        if exists(select 1 from public.worksheet_items where user_id=owner_id and worksheet_id=sheet_id and kind='next_step' and content=next_item) then row_skipped := row_skipped+1;
        else insert into public.worksheet_items(user_id,worksheet_id,kind,content) values(owner_id,sheet_id,'next_step',next_item); row_added := row_added+1; end if;
      end if;
      added := added+row_added; skipped := skipped+row_skipped;
    exception when data_exception or check_violation or raise_exception then
      rejected := rejected+1;
      rejections := rejections || jsonb_build_array(jsonb_build_object('row_number',csv_row,'message',sqlerrm));
    end;
  end loop;
  return jsonb_build_object('added',added,'skipped',skipped,'rejected',rejected,'rejections',rejections);
end;
$$;
revoke all on function public.import_logbook(jsonb) from public, anon;
grant execute on function public.import_logbook(jsonb) to authenticated;
