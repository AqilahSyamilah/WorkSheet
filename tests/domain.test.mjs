import test from 'node:test';
import assert from 'node:assert/strict';
import { today, shift, shiftMonth, monday, monthDays, timeGreeting, greetingName } from '../lib/dates.ts';
import { searchWorksheets, projectShares, richDocument, richPrefix, serializeRichText, contentText, contentFits, checklistLines, documentText, retainedCompletedLines, checklistContent, serializeChecklist, completedChecklistLines, prioritiseProgress } from '../lib/model.ts';

test('Kuala Lumpur day changes at 16:00 UTC, independent of host timezone', () => {
  assert.equal(today(new Date('2026-12-06T15:59:59Z')), '2026-12-06');
  assert.equal(today(new Date('2026-12-06T16:00:00Z')), '2026-12-07');
});

test('greetings change at Malaysia morning, afternoon and evening boundaries', () => {
  assert.equal(timeGreeting(new Date('2026-12-06T20:59:00Z')), 'Good evening');
  assert.equal(timeGreeting(new Date('2026-12-06T21:00:00Z')), 'Good morning');
  assert.equal(timeGreeting(new Date('2026-12-07T03:59:00Z')), 'Good morning');
  assert.equal(timeGreeting(new Date('2026-12-07T04:00:00Z')), 'Good afternoon');
  assert.equal(timeGreeting(new Date('2026-12-07T08:59:00Z')), 'Good afternoon');
  assert.equal(timeGreeting(new Date('2026-12-07T09:00:00Z')), 'Good evening');
  assert.equal(greetingName({ display_name: ' Aqilah ', full_name: 'Another Name' }), 'Aqilah');
  assert.equal(greetingName({ full_name: 'Aqilah Syamilah' }), 'Aqilah');
  assert.equal(greetingName({}, 'aqilah.najib@example.test'), 'Aqilah');
  assert.equal(greetingName({}), '');
});
test('calendar handles month, year, week and leap-day boundaries', () => {
  assert.equal(shift('2024-02-28', 1), '2024-02-29');
  assert.equal(shiftMonth('2026-12-31', 1), '2027-01-01');
  assert.equal(monday('2027-01-03'), '2026-12-28');
  const days = monthDays('2026-02-15');
  assert.equal(days[0], '2026-01-26');
  assert.equal(days.at(-1), '2026-03-01');
  assert.equal(days.length % 7, 0);
});
const records = {
  projects: [{ id: 'p1', name: 'Blue project', color: '#385b70' }, { id: 'p2', name: 'Sage project', color: '#4b6540' }],
  worksheets: [{ id: 's1', work_date: '2026-12-07' }, { id: 's2', work_date: '2026-11-30' }],
  work_logs: [{ id: '1', worksheet_id: 's1', project_id: 'p1', content: 'Budget reconciled' }, { id: '2', worksheet_id: 's1', project_id: 'p1', content: 'Reviewed data' }, { id: '3', worksheet_id: 's1', project_id: null, content: 'General admin' }, { id: '4', worksheet_id: 's2', project_id: 'p2', content: 'Chatbot verified' }],
  worksheet_items: [{ id: 'i1', worksheet_id: 's1', kind: 'next_step', content: 'Ask finance' }],
};
test('search finds log text, project names and individual items, with date/project filters', () => {
  assert.deepEqual(searchWorksheets(records, 'BUDGET', '', '', '').map(s => s.id), ['s1']);
  assert.equal(searchWorksheets(records, 'sage project', '', '', '').length, 1);
  assert.equal(searchWorksheets(records, 'finance', '', '', '').length, 1);
  assert.equal(searchWorksheets(records, 'budget', 'p2', '', '').length, 0);
  assert.equal(searchWorksheets(records, 'chatbot', '', '2026-12-01', '').length, 0);
  assert.equal(searchWorksheets(records, '', '', '', '2026-11-30')[0].id, 's2');
});
test('project percentages count updates and include unassigned updates', () => {
  const { total, shares } = projectShares(records, '2026-12');
  assert.equal(total, 3);
  assert.equal(shares.find(s => s.id === 'p1').count, 2);
  assert.ok(Math.abs(shares.find(s => s.id === 'p1').percent - 200 / 3) < 0.0001);
  assert.equal(shares.find(s => s.id === '').count, 1);
  assert.equal(projectShares(records).total, 4);
  assert.deepEqual(projectShares(records, '2027'), { total: 0, shares: [] });
});

test('formatting round-trips without converting existing plain text to markup', () => {
  const text = 'Budget review\nNext line <script>literal text</script>';
  assert.equal(serializeRichText(richDocument(text)), text);
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Budget review', marks: [{ type: 'bold' }, { type: 'underline' }, { type: 'textStyle', attrs: { color: '#a64b35' } }] }] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ask finance' }] }] }] }] };
  const saved = serializeRichText(doc);
  assert.ok(saved.startsWith(richPrefix));
  assert.deepEqual(richDocument(saved), doc);
  assert.equal(contentText(saved), 'Budget review\nAsk finance');
  const richRecords = { ...records, work_logs: [{ ...records.work_logs[0], content: saved }] };
  assert.equal(searchWorksheets(richRecords, 'ask finance', '', '', '').length, 1);
  assert.equal(searchWorksheets(richRecords, 'textStyle', '', '', '').length, 0);
  assert.equal(contentFits(saved, 4000), true);
  assert.equal(contentFits(saved, 10), false);
});

test('empty rich text and invalid encoded documents are handled safely', () => {
  assert.equal(serializeRichText({ type: 'doc', content: [{ type: 'paragraph' }] }), '');
  const invalid = richPrefix + '{bad json';
  assert.equal(contentText(invalid), invalid);
  const invalidNode = richPrefix + JSON.stringify({ type: 'doc', content: [{ type: 'text', text: { malicious: true } }] });
  assert.equal(contentText(invalidNode), invalidNode);
});

test('checklists split pasted lines, rich lists and soft breaks without losing formatting', () => {
  assert.deepEqual(checklistLines('First\r\n\nSecond').map(documentText), ['First', 'Second']);
  const bold = { type: 'text', text: 'First', marks: [{ type: 'bold' }] };
  const value = richPrefix + JSON.stringify({ type: 'doc', content: [{ type: 'orderedList', content: [
    { type: 'listItem', content: [{ type: 'paragraph', content: [bold, { type: 'hardBreak' }, { type: 'text', text: 'Second' }] }] },
    { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Third' }] }] },
  ] }] });
  const lines = checklistLines(value);
  assert.deepEqual(lines.map(documentText), ['First', 'Second', 'Third']);
  assert.deepEqual(lines[0].content[0], bold);
  assert.deepEqual(retainedCompletedLines('First\nSecond\nThird', 'New\nThird\nFirst\nChanged', [0, 2]), [1, 2]);
  assert.deepEqual(retainedCompletedLines('Same\nSame', 'Same\nSame', [1]), [1]);
});

test('completion persists in existing content, renders and searches as normal text', () => {
  const saved = serializeChecklist('First\nSecond', [1]);
  assert.deepEqual(checklistContent(saved), { content: 'First\nSecond', completed: [1] });
  assert.deepEqual(completedChecklistLines({ content: saved }), [1]);
  assert.equal(contentText(saved), 'First\nSecond');
  assert.deepEqual(checklistLines(saved).map(documentText), ['First', 'Second']);
  const restored = serializeChecklist(saved, []);
  assert.deepEqual(completedChecklistLines({ content: restored, completed_lines: [1] }), []);
  assert.equal(checklistContent(restored).content, 'First\nSecond');
  const formatted = serializeRichText({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Bold item', marks: [{ type: 'bold' }] }] }] });
  assert.deepEqual(richDocument(serializeChecklist(formatted, [0])), richDocument(formatted));
  assert.equal(contentText(serializeChecklist(formatted, [0])), 'Bold item');
});

test('crossing out a rich list near the database limit does not inflate it beyond the limit', () => {
  const doc = { type: 'doc', content: [{ type: 'orderedList', attrs: { start: 1 }, content: Array.from({ length: 5 }, (_, i) => ({ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: `Task ${i}: ` + 'description '.repeat(5) }] }] })) }] };
  let original = richPrefix + JSON.stringify(doc);
  assert.ok(original.length < 1000);
  doc.content[0].content[4].content[0].content[0].text += 'x'.repeat(1000 - original.length);
  original = richPrefix + JSON.stringify(doc);
  assert.equal(original.length, 1000);
  const saved = serializeChecklist(original, [2]);
  assert.ok(saved.length <= 1000);
  assert.deepEqual(richDocument(saved), richDocument(original));
  assert.deepEqual(completedChecklistLines({ content: saved }), [2]);
});

test('priority progress counts individual lines, ignores notes and stale or duplicate checks', () => {
  assert.deepEqual(prioritiseProgress([]), { total: 0, completed: 0, pending: 0 });
  const entries = [
    { kind: 'prioritise', content: serializeChecklist('First\nSecond\nThird', [0, 0, 99]) },
    { kind: 'prioritise', content: serializeChecklist('Fourth', [0]) },
    { kind: 'next_step', content: 'Notes\nMore notes' },
  ];
  assert.deepEqual(prioritiseProgress(entries), { total: 4, completed: 2, pending: 2 });
});
