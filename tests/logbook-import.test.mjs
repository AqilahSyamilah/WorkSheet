import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLogbookCsv, suggestColumns, parseImportDate, mapLogbook, validateImportRows, encodeImportText, MAX_IMPORT_ROWS } from '../lib/logbook-import.ts';

const project = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Alpha' };
test('CSV parser preserves UTF-8, quoted commas, escaped quotes and CRLF cells with physical row numbers', () => {
  const table = parseLogbookCsv('\uFEFFDate,Activity,Project\r\n07/12/2026,"Reviewed, café ""totals""\r\nNext line",Alpha\r\n08/12/2026,Another update,\r\n');
  assert.deepEqual(table.headers, ['Date', 'Activity', 'Project']);
  assert.equal(table.rows[0].values[1], 'Reviewed, café "totals"\r\nNext line');
  assert.deepEqual(table.rows.map(row => row.row_number), [2, 4]);
  assert.equal(suggestColumns(table.headers).content, '1');
  assert.throws(() => parseLogbookCsv('Date,Activity\n2026-12-07,"unfinished'), /quoted field/);
  assert.throws(() => parseLogbookCsv('Date,Activity\n' + '2026-12-07,test\n'.repeat(MAX_IMPORT_ROWS + 1)), /1,000/);
});
test('date formats require an explicit choice for ambiguous dates and reject impossible dates', () => {
  assert.throws(() => parseImportDate('07/12/2026', 'auto'), /Ambiguous/);
  assert.equal(parseImportDate('07/12/2026', 'DMY'), '2026-12-07');
  assert.equal(parseImportDate('07/12/2026', 'MDY'), '2026-07-12');
  assert.equal(parseImportDate('31/12/2026', 'auto'), '2026-12-31');
  assert.equal(parseImportDate('12/31/2026', 'auto'), '2026-12-31');
  assert.equal(parseImportDate('2028-02-29', 'DMY'), '2028-02-29');
  assert.throws(() => parseImportDate('31/02/2026', 'DMY'), /Invalid/);
  assert.throws(() => parseImportDate('2026-02-29', 'auto'), /Invalid/);
  assert.throws(() => parseImportDate('1/1/26', 'DMY'), /Invalid/);
});
test('column mapping, default and resolved projects preserve the source wording exactly', () => {
  const table = parseLogbookCsv('When,Notes,Client,Focus,Next\n07/12/2026,"  Keep this wording\nand whitespace  ",Unknown,Priority,Next item\n08/12/2026,Blank project,,,\n31/02/2026,Invalid,Alpha,,');
  const columns = { date: '0', content: '1', project: '2', prioritise: '3', next_step: '4' };
  const result = mapLogbook(table, columns, 'DMY', [project], project.id, { Unknown: '__unassigned' });
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].content, '  Keep this wording\nand whitespace  ');
  assert.equal(result.rows[0].project_id, null);
  assert.equal(result.rows[1].project_id, project.id);
  assert.equal(result.issues[0].row_number, 5);
  const matched = mapLogbook(table, columns, 'DMY', [project], '', { Unknown: project.id });
  assert.equal(matched.rows[0].project_id, project.id);
  assert.throws(() => mapLogbook(table, { ...columns, content: '0' }, 'DMY', [project], '', {}), /different/);
  assert.equal(mapLogbook(table, columns, 'DMY', [project], '', {}).issues[0].row_number, 2);
});
test('server row validation rejects forged projects, dates, null characters and overlong text', () => {
  const row = { row_number: 2, date: '2026-12-07', content: 'Activity', project_id: project.id, prioritise: '', next_step: '' };
  assert.equal(validateImportRows([row], new Set([project.id])).rows.length, 1);
  for (const changes of [{ date: '2026-02-30' }, { project_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }, { content: 'a\0b' }, { content: 'x'.repeat(4001) }, { prioritise: 'x'.repeat(1001) }, { content: ' \n ' }]) {
    const result = validateImportRows([{ ...row, ...changes }], new Set([project.id]));
    assert.equal(result.rows.length, 0); assert.equal(result.issues[0].row_number, 2);
  }
  assert.throws(() => validateImportRows([], new Set()), /1,000/);
  const literal = 'worksheet:rich:v1:{"type":"doc","content":[]}';
  assert.equal(JSON.parse(encodeImportText(literal).slice('worksheet:rich:v1:'.length)).content[0].content[0].text, literal);
});
