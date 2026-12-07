import test from 'node:test';
import assert from 'node:assert/strict';
import { countdownLabel, upcomingCountdowns, validCountdownDate } from '../lib/countdowns.ts';
import { today } from '../lib/dates.ts';

test('countdown durations follow each Calendar view with useful remainders', () => {
  assert.equal(countdownLabel('2027-01-15', '2026-12-07', 'Month'), '1 month 1 week 1 day left');
  assert.equal(countdownLabel('2027-01-15', '2026-12-07', 'Week'), '5 weeks 4 days left');
  assert.equal(countdownLabel('2027-01-15', '2026-12-07', 'Day'), '39 days left');
  for (const view of ['Month', 'Week', 'Day']) {
    assert.equal(countdownLabel('2026-12-13', '2026-12-07', view), '6 days left');
    assert.equal(countdownLabel('2026-12-08', '2026-12-07', view), '1 day left');
    assert.equal(countdownLabel('2026-12-07', '2026-12-07', view), 'Today');
    assert.equal(countdownLabel('2026-12-06', '2026-12-07', view), 'Ended');
  }
});

test('countdown months clamp to real month ends, including leap years', () => {
  assert.equal(countdownLabel('2027-02-28', '2027-01-31', 'Month'), '1 month left');
  assert.equal(countdownLabel('2028-02-29', '2028-01-31', 'Month'), '1 month left');
  assert.equal(countdownLabel('2028-03-01', '2028-01-31', 'Month'), '1 month 1 day left');
  assert.equal(countdownLabel('2027-02-27', '2027-01-31', 'Month'), '3 weeks 6 days left');
  assert.equal(validCountdownDate('2028-02-29'), true);
  assert.equal(validCountdownDate('2027-02-29'), false);
  assert.equal(validCountdownDate('2027-04-31'), false);
  assert.equal(validCountdownDate('0000-01-01'), false);
  assert.equal(validCountdownDate('infinity'), false);
});

test('countdown Today/Ended boundary uses Malaysia midnight and filters Home independently', () => {
  const rows = [
    { id: '1', title: 'Later', target_date: '2026-12-09', show_on_home: true },
    { id: '2', title: 'Due', target_date: '2026-12-07', show_on_home: false },
    { id: '3', title: 'Past', target_date: '2026-12-06', show_on_home: true },
  ];
  const before = today(new Date('2026-12-07T15:59:59Z'));
  const after = today(new Date('2026-12-07T16:00:00Z'));
  assert.equal(countdownLabel(rows[1].target_date, before, 'Day'), 'Today');
  assert.equal(countdownLabel(rows[1].target_date, after, 'Day'), 'Ended');
  assert.deepEqual(upcomingCountdowns(rows, before).map(row => row.title), ['Due', 'Later']);
  assert.deepEqual(upcomingCountdowns(rows, before, true).map(row => row.title), ['Later']);
  assert.deepEqual(upcomingCountdowns(rows, after).map(row => row.title), ['Later']);
  assert.equal(rows.length, 3);
});
