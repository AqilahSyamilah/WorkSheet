export type Project = { id: string; name: string; color: string; user_id: string };
export type Worksheet = { id: string; work_date: string; user_id: string };
export type Entry = { id: string; worksheet_id: string; user_id: string; content: string; created_at: string; project_id?: string | null; kind?: 'prioritise' | 'next_step' };
export type Records = { projects: Project[]; worksheets: Worksheet[]; work_logs: Entry[]; worksheet_items: Entry[] };
export const emptyRecords = (): Records => ({ projects: [], worksheets: [], work_logs: [], worksheet_items: [] });
export const palette = ['#a64b35', '#506b43', '#936817', '#79546f', '#6f7138', '#a34f65'];

// Versioned JSON inside the existing content field keeps older plain-text records
// compatible without a database change. Never render stored content as HTML.
export const richPrefix = 'worksheet:rich:v1:';
export type RichNode = { type: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string; attrs?: Record<string, unknown> }[]; content?: RichNode[] };
export function richDocument(value: string): RichNode {
  if (value.startsWith(richPrefix)) {
    try {
      const parsed = JSON.parse(value.slice(richPrefix.length));
      let count = 0;
      const valid = (node: RichNode, depth = 0): boolean => !!node && typeof node.type === 'string' && depth < 24 && ++count < 4000 &&
        (node.text === undefined || typeof node.text === 'string') &&
        (node.content === undefined || (Array.isArray(node.content) && node.content.every(child => valid(child, depth + 1)))) &&
        (node.marks === undefined || (Array.isArray(node.marks) && node.marks.every(mark => mark && typeof mark.type === 'string')));
      if (parsed.type === 'doc' && Array.isArray(parsed.content) && valid(parsed)) return parsed;
    } catch { /* An invalid encoded record remains visible as literal text. */ }
  }
  return { type: 'doc', content: value.split('\n').map(line => ({ type: 'paragraph', ...(line ? { content: [{ type: 'text', text: line }] } : {}) })) };
}
export function documentText(node: RichNode): string {
  if (node.type === 'text') return node.text || '';
  if (node.type === 'hardBreak') return '\n';
  const separator = ['doc', 'bulletList', 'orderedList', 'listItem', 'blockquote'].includes(node.type) ? '\n' : '';
  return (node.content || []).map(documentText).join(separator);
}
export function contentText(value: string): string { return value.startsWith(richPrefix) ? documentText(richDocument(value)) : value; }
export function serializeRichText(doc: RichNode): string {
  const text = documentText(doc);
  if (!text.trim()) return '';
  const formatted = (node: RichNode): boolean => !!node.marks?.length || !['doc', 'paragraph', 'text', 'hardBreak'].includes(node.type) || !!node.content?.some(formatted);
  return formatted(doc) ? richPrefix + JSON.stringify(doc) : text;
}
export function contentFits(value: string, limit: number): boolean { return value.length <= limit; }

export function searchWorksheets(records: Records, query: string, project: string, from: string, to: string): Worksheet[] {
  const term = query.trim().toLocaleLowerCase();
  return records.worksheets.filter(sheet => {
    if ((from && sheet.work_date < from) || (to && sheet.work_date > to)) return false;
    const logs = records.work_logs.filter(log => log.worksheet_id === sheet.id && (!project || log.project_id === project));
    if (project && !logs.length) return false;
    const content = [sheet.work_date, ...logs.flatMap(log => [contentText(log.content), records.projects.find(p => p.id === log.project_id)?.name ?? 'Unassigned']),
      ...records.worksheet_items.filter(item => item.worksheet_id === sheet.id).map(item => contentText(item.content))].join(' ').toLocaleLowerCase();
    return content.includes(term);
  }).sort((a, b) => b.work_date.localeCompare(a.work_date));
}

export function projectShares(records: Records, month = '') {
  const sheets = new Set(records.worksheets.filter(s => s.work_date.startsWith(month)).map(s => s.id));
  const counts = new Map<string, number>();
  for (const log of records.work_logs) {
    if (sheets.has(log.worksheet_id)) counts.set(log.project_id || '', (counts.get(log.project_id || '') || 0) + 1);
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  return { total, shares: [...counts].map(([id, count]) => ({ id, count, percent: 100 * count / total })).sort((a, b) => b.count - a.count) };
}
