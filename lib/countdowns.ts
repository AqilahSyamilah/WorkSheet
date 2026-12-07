export type Countdown = { id: string; user_id: string; title: string; target_date: string; show_on_home: boolean };
export type CountdownView = 'Month' | 'Week' | 'Day';

export function validCountdownDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '0001-01-01' && value <= '9999-12-31' &&
    !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
}

export function upcomingCountdowns(rows: Countdown[], current: string, homeOnly = false): Countdown[] {
  return rows.filter(row => row.target_date >= current && (!homeOnly || row.show_on_home))
    .sort((a, b) => a.target_date.localeCompare(b.target_date) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

// UTC arithmetic on date-only values avoids host timezone/DST changes. The caller
// supplies today's Kuala Lumpur date, independently of the Calendar selection.
export function countdownLabel(target: string, current: string, view: CountdownView): string {
  let days = Math.round((Date.parse(`${target}T12:00:00Z`) - Date.parse(`${current}T12:00:00Z`)) / 86400000);
  if (days < 0) return 'Ended';
  if (days === 0) return 'Today';
  const parts: string[] = [];
  const part = (count: number, unit: string) => { if (count) parts.push(`${count} ${unit}${count === 1 ? '' : 's'}`); };
  if (view === 'Month' && days >= 7) {
    const start = new Date(`${current}T12:00:00Z`);
    const end = new Date(`${target}T12:00:00Z`);
    let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
    const anniversary = (count: number) => {
      const result = new Date(start);
      result.setUTCDate(1);
      result.setUTCMonth(result.getUTCMonth() + count);
      const last = new Date(result); last.setUTCMonth(last.getUTCMonth() + 1); last.setUTCDate(0);
      result.setUTCDate(Math.min(start.getUTCDate(), last.getUTCDate()));
      return result;
    };
    if (anniversary(months) > end) months--;
    part(months, 'month');
    days = Math.round((end.getTime() - anniversary(months).getTime()) / 86400000);
  }
  if (view !== 'Day') { part(Math.floor(days / 7), 'week'); days %= 7; }
  part(days, 'day');
  return `${parts.join(' ')} left`;
}
