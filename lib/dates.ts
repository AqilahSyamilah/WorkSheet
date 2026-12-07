export function today(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (name: string) => parts.find(p => p.type === name)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function timeGreeting(now = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', hourCycle: 'h23' }).format(now));
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function greetingName(metadata: Record<string, unknown> = {}, email = ''): string {
  for (const key of ['display_name', 'first_name', 'full_name', 'name']) {
    const value = metadata[key];
    if (typeof value === 'string' && value.trim()) return value.trim().split(/\s+/)[0];
  }
  const local = email.split('@')[0].split(/[._+\-\d]/)[0];
  return local ? local.charAt(0).toLocaleUpperCase() + local.slice(1) : '';
}

export function shift(day: string, amount: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

export function monday(day: string): string {
  return shift(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7));
}

export function shiftMonth(day: string, amount: number): string {
  const date = new Date(`${day.slice(0, 7)}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 10);
}

export function monthDays(day: string): string[] {
  const first = `${day.slice(0, 7)}-01`;
  const end = shift(shiftMonth(first, 1), -1);
  const start = monday(first);
  const count = Math.ceil((Date.parse(end) - Date.parse(start) + 86400000) / (86400000 * 7)) * 7;
  return Array.from({ length: count }, (_, i) => shift(start, i));
}

export function dateLabel(day: string, options: Intl.DateTimeFormatOptions = {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
}): string {
  return new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`));
}
