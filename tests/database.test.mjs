import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

// Real PostgreSQL in an ephemeral WASM process. No Supabase credentials or live data.
test('versioned migrations enforce RLS, ownership and daily uniqueness', async t => {
  const db = new PGlite();
  const alice = '11111111-1111-4111-8111-111111111111';
  const bob = '22222222-2222-4222-8222-222222222222';
  const projectA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const projectB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const sheetA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const sheetB = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;
    insert into auth.users values ('${alice}'), ('${bob}');
  `);
  for (const file of (await readdir(new URL('../supabase/migrations/', import.meta.url))).filter(f => f.endsWith('.sql')).sort()) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
  }
  const as = async (role, user = '') => { await db.exec(`reset role; set role ${role}; select set_config('request.jwt.claim.sub', '${user}', false);`); };
  const rejects = async (sql, pattern = /row-level security|permission denied|foreign key|unique constraint|check constraint/i) => assert.rejects(db.exec(sql), pattern);
  try {
    await t.test('signed-out role cannot read or write any application table', async () => {
      await as('anon');
      for (const table of ['projects', 'worksheets', 'work_logs', 'worksheet_items', 'countdowns', 'notes']) {
        await rejects(`select * from public.${table}`);
        await rejects(`insert into public.${table} default values`);
      }
    });
    await as('authenticated', alice);
    await db.exec(`insert into projects(id,user_id,name) values ('${projectA}','${alice}','Alice project'); insert into worksheets(id,user_id,work_date) values ('${sheetA}','${alice}','2026-12-07'); insert into work_logs(worksheet_id,user_id,project_id,content) values ('${sheetA}','${alice}','${projectA}','Private budget update'); insert into worksheet_items(worksheet_id,user_id,kind,content) values ('${sheetA}','${alice}','prioritise','Private priority'), ('${sheetA}','${alice}','next_step','Private next step');`);
    await as('authenticated', bob);
    await db.exec(`insert into projects(id,user_id,name) values ('${projectB}','${bob}','Bob project'); insert into worksheets(id,user_id,work_date) values ('${sheetB}','${bob}','2026-12-07');`);
    await t.test('second account sees no first-account records', async () => {
      for (const table of ['projects', 'worksheets', 'work_logs', 'worksheet_items']) {
        assert.equal((await db.query(`select * from ${table} where user_id = '${alice}'`)).rows.length, 0);
      }
    });
    await t.test('cross-account updates and deletes affect no rows', async () => {
      for (const table of ['projects', 'worksheets', 'work_logs', 'worksheet_items']) {
        assert.equal((await db.query(`update ${table} set user_id = '${bob}' where user_id = '${alice}' returning id`)).rows.length, 0);
        assert.equal((await db.query(`delete from ${table} where user_id = '${alice}' returning id`)).rows.length, 0);
      }
    });
    await t.test('forged owners, worksheet links and project links are rejected', async () => {
      await rejects(`insert into projects(user_id,name) values ('${alice}','Forged')`);
      await rejects(`insert into worksheets(user_id,work_date) values ('${alice}','2026-12-08')`);
      await rejects(`insert into work_logs(worksheet_id,user_id,content) values ('${sheetA}','${bob}','Forged link')`);
      await rejects(`insert into work_logs(worksheet_id,user_id,project_id,content) values ('${sheetB}','${bob}','${projectA}','Forged project')`);
      await rejects(`insert into work_logs(worksheet_id,user_id,content) values ('${sheetA}','${alice}','Forged owner')`);
      await rejects(`insert into worksheet_items(worksheet_id,user_id,kind,content) values ('${sheetA}','${bob}','prioritise','Forged')`);
      await rejects(`insert into worksheet_items(worksheet_id,user_id,kind,content) values ('${sheetA}','${alice}','next_step','Forged')`);
    });
    await t.test('one worksheet per user/date, independent between users', async () => {
      await rejects(`insert into worksheets(user_id,work_date) values ('${bob}','2026-12-07')`);
      assert.equal((await db.query('select * from worksheets')).rows.length, 1);
    });
    await as('authenticated', alice);
    await t.test('owners may read, edit and delete their own logs and items', async () => {
      assert.equal((await db.query('select * from work_logs')).rows.length, 1);
      assert.equal((await db.query(`update work_logs set content = 'Changed' returning id`)).rows.length, 1);
      assert.equal((await db.query(`update worksheet_items set content = 'Changed' returning id`)).rows.length, 2);
      await rejects(`update projects set user_id = '${bob}' where id = '${projectA}'`);
      await rejects(`update work_logs set worksheet_id = '${sheetB}'`);
      await rejects(`update worksheet_items set worksheet_id = '${sheetB}'`);
      await rejects(`update work_logs set project_id = '${projectB}'`);
      assert.equal((await db.query(`delete from worksheet_items returning id`)).rows.length, 2);
    });
    await t.test('deleting a project preserves logs as unassigned; worksheets cascade', async () => {
      await db.exec(`delete from projects where id = '${projectA}'`);
      assert.equal((await db.query('select project_id from work_logs')).rows[0].project_id, null);
      await db.exec(`delete from worksheets where id = '${sheetA}'`);
      assert.equal((await db.query('select * from work_logs')).rows.length, 0);
    });
    await t.test('authenticated role with no UID has no data access', async () => {
      await as('authenticated');
      assert.equal((await db.query('select * from worksheets')).rows.length, 0);
      await rejects(`insert into projects(user_id,name) values ('${bob}','No session')`);
    });
    await t.test('daily editor saves multiple updates/items atomically and rejects duplicates', async () => {
      await as('authenticated', alice);
      const updates = JSON.stringify([{ content: 'First update', project_id: '' }, { content: 'Second update', project_id: '' }]);
      await db.query('select public.save_daily_log($1, $2::jsonb, $3::text[], $4::text[], true)', ['2026-12-08', updates, ['Priority one', 'Priority two'], ['Next step']]);
      assert.equal((await db.query('select * from work_logs')).rows.length, 2);
      assert.equal((await db.query('select * from worksheet_items')).rows.length, 3);
      await rejects(`select public.save_daily_log('2026-12-08', '${updates}'::jsonb, '{}', '{}', true)`, /already exists/);
      const invalid = JSON.stringify([{ content: 'Would be saved', project_id: '' }, { content: 'Forbidden project', project_id: projectB }]);
      await rejects(`select public.save_daily_log('2026-12-08', '${invalid}'::jsonb)`);
      assert.equal((await db.query('select content from work_logs order by content')).rows[0].content, 'First update');
      assert.equal((await db.query('select * from worksheet_items')).rows.length, 3);
      await as('authenticated', bob);
      assert.equal((await db.query(`select * from work_logs where user_id = '${alice}'`)).rows.length, 0);
      await as('anon');
      await rejects(`select public.save_daily_log('2026-12-08', '${updates}'::jsonb)`);
    });
    await t.test('countdowns are date-only, private, and editable only by their owner', async () => {
      await as('authenticated', alice);
      const { rows: [row] } = await db.query(`insert into countdowns(user_id,title,target_date) values ('${alice}','Submission','2027-01-15') returning id,show_on_home,pg_typeof(target_date)::text as date_type`);
      assert.equal(row.show_on_home, false);
      assert.equal(row.date_type, 'date');
      await rejects(`insert into countdowns(user_id,title,target_date) values ('${alice}','  ','2027-01-15')`);
      await rejects(`insert into countdowns(user_id,title,target_date) values ('${alice}','Invalid','infinity')`);
      await as('authenticated', bob);
      assert.equal((await db.query('select * from countdowns')).rows.length, 0);
      assert.equal((await db.query(`update countdowns set title='Forged' where id='${row.id}' returning id`)).rows.length, 0);
      assert.equal((await db.query(`delete from countdowns where id='${row.id}' returning id`)).rows.length, 0);
      await rejects(`insert into countdowns(user_id,title,target_date) values ('${alice}','Forged','2027-01-15')`);
      await as('authenticated', alice);
      await rejects(`update countdowns set user_id='${bob}' where id='${row.id}'`);
      assert.equal((await db.query(`update countdowns set title='Changed',target_date='2027-02-01',show_on_home=true where id='${row.id}' returning id`)).rows.length, 1);
      await as('authenticated');
      assert.equal((await db.query('select * from countdowns')).rows.length, 0);
      await rejects(`insert into countdowns(user_id,title,target_date) values ('${alice}','No session','2027-01-15')`);
      await as('anon');
      await rejects(`update countdowns set title='Anonymous'`);
      await rejects('delete from countdowns');
      await as('authenticated', alice);
      assert.equal((await db.query(`delete from countdowns where id='${row.id}' returning id`)).rows.length, 1);
    });
    await t.test('logbook import appends, preserves wording, skips repeats and rejects invalid or foreign rows', async () => {
      await as('authenticated', alice);
      const importProject = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
      await db.exec(`insert into projects(id,user_id,name) values('${importProject}','${alice}','Import project'); insert into worksheets(user_id,work_date) values('${alice}','2026-10-01'); insert into work_logs(user_id,worksheet_id,content) select '${alice}',id,'Existing note' from worksheets where user_id='${alice}' and work_date='2026-10-01';`);
      const make = (row_number, date, content, project_id = null, prioritise = '', next_step = '') => ({ row_number, date, content, project_id, prioritise, next_step });
      const rows = [make(2, '2026-10-01', 'Existing note'), make(3, '2026-10-01', 'Imported update', importProject, 'Review totals', 'Ask finance'), make(4, '2026-10-01', 'Another update'), make(5, '2026-10-02', 'Another day'), make(6, '2026-02-30', 'Invalid date'), make(7, '2026-10-03', 'Foreign project', projectB), make(8, '2026-10-01', '  Quoted, wording\r\ncontinued  ')];
      const run = async input => (await db.query('select public.import_logbook($1::jsonb) as result', [JSON.stringify(input)])).rows[0].result;
      const first = await run(rows);
      assert.equal(first.added, 6); assert.equal(first.skipped, 1); assert.equal(first.rejected, 2);
      assert.deepEqual(first.rejections.map(issue => issue.row_number).sort(), [6, 7]);
      const sheets = await db.query(`select * from worksheets where user_id='${alice}' and work_date between '2026-10-01' and '2026-10-03'`);
      assert.equal(sheets.rows.length, 2);
      assert.equal((await db.query(`select content from work_logs where content like '  Quoted%'`)).rows[0].content, '  Quoted, wording\r\ncontinued  ');
      assert.equal((await db.query(`select * from work_logs where content='Existing note'`)).rows.length, 1);
      const repeat = await run(rows);
      assert.equal(repeat.added, 0); assert.equal(repeat.skipped, 7); assert.equal(repeat.rejected, 2);
      const withinFile = await run([make(9, '2026-10-02', 'Same twice'), make(10, '2026-10-02', 'Same twice')]);
      assert.equal(withinFile.added, 1); assert.equal(withinFile.skipped, 1);
      const invalid = await run([make(11, '2026-10-03', 'Overlong optional', null, 'x'.repeat(1001))]);
      assert.equal(invalid.rejected, 1);
      assert.equal((await db.query(`select * from worksheets where work_date='2026-10-03'`)).rows.length, 0);
      await as('authenticated', bob);
      assert.equal((await db.query(`select * from work_logs where user_id='${alice}'`)).rows.length, 0);
      assert.equal((await run([make(2, '2026-10-01', 'Bob own entry')])).added, 1);
      assert.equal((await run([make(3, '2026-10-04', 'Forged', importProject)])).rejected, 1);
      await as('authenticated');
      await rejects(`select public.import_logbook('${JSON.stringify([make(2, '2026-10-01', 'No account')])}'::jsonb)`, /Sign in/);
      await as('anon');
      await rejects(`select public.import_logbook('[]'::jsonb)`);
    });
    await t.test('notes enforce owner-only CRUD, forged-owner rejection and content bounds', async () => {
      await as('authenticated', alice);
      const result = await db.query(`insert into notes(user_id,title,stickies,nodes) values ('${alice}','Private note','[{"id":"s","text":"Remember"}]','[]') returning id`);
      const id = result.rows[0].id;
      await as('authenticated', bob);
      assert.equal((await db.query('select * from notes')).rows.length, 0);
      assert.equal((await db.query(`update notes set title='Forged' where id='${id}' returning id`)).rows.length, 0);
      assert.equal((await db.query(`delete from notes where id='${id}' returning id`)).rows.length, 0);
      await rejects(`insert into notes(user_id,title) values ('${alice}','Forged')`);
      await as('authenticated', alice);
      await rejects(`update notes set user_id='${bob}' where id='${id}'`);
      await rejects(`update notes set title=repeat('x',121) where id='${id}'`);
      await rejects(`update notes set nodes='{}' where id='${id}'`);
      assert.equal((await db.query(`update notes set content='Changed' where id='${id}' returning id`)).rows.length, 1);
      assert.equal((await db.query(`delete from notes where id='${id}' returning id`)).rows.length, 1);
    });
  } finally { await db.close(); }
});
