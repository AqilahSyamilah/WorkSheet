import Link from 'next/link';
import { checklistLines, completedChecklistLines, documentText, prioritiseProgress, type Records } from '@/lib/model';
import { dateLabel } from '@/lib/dates';

export default function PriorityReminder({ records }: { records: Records }) {
  const pending = records.worksheets.map(worksheet => {
    const entries = records.worksheet_items.filter(entry => entry.worksheet_id === worksheet.id && entry.kind === 'prioritise');
    const progress = prioritiseProgress(entries);
    const preview = entries.flatMap(entry => {
      const completed = new Set(completedChecklistLines(entry));
      return checklistLines(entry.content).filter((_, index) => !completed.has(index)).map(documentText);
    }).slice(0, 3);
    return { worksheet, ...progress, preview };
  }).filter(group => group.pending > 0).sort((a, b) => a.worksheet.work_date.localeCompare(b.worksheet.work_date));
  if (!pending.length) return null;
  const count = pending.reduce((sum, group) => sum + group.pending, 0);
  return <section className="card priority-reminder" aria-labelledby="priority-reminder-title">
    <p className="eyebrow">A LITTLE REMINDER</p>
    <h2 id="priority-reminder-title">Pending priorities</h2>
    <p className="muted">{count} {count === 1 ? 'item still needs' : 'items still need'} your attention.</p>
    <ul className="priority-reminder-list">{pending.map(group => <li key={group.worksheet.id}>
      <div className="row"><Link href={`/worksheets?date=${group.worksheet.work_date}&section=prioritise`}>{dateLabel(group.worksheet.work_date)}</Link><span className="priority-pending">{group.pending} pending</span></div>
      <ul className="priority-preview">{group.preview.map((text, index) => <li key={index}>{text}</li>)}</ul>
      {group.pending > group.preview.length && <p className="muted">+{group.pending - group.preview.length} more</p>}
    </li>)}</ul>
  </section>;
}
