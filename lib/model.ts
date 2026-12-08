export type Project = { id: string; name: string; color: string; user_id: string };
export type Worksheet = { id: string; work_date: string; user_id: string };
export type Entry = { id: string; worksheet_id: string; user_id: string; content: string; created_at: string; project_id?: string | null; kind?: 'prioritise' | 'next_step'; completed_lines?: number[] };
export type Records = { projects: Project[]; worksheets: Worksheet[]; work_logs: Entry[]; worksheet_items: Entry[] };
export const emptyRecords = (): Records => ({ projects: [], worksheets: [], work_logs: [], worksheet_items: [] });
export const palette = ['#a64b35', '#506b43', '#936817', '#79546f', '#6f7138', '#a34f65'];

// Versioned JSON inside the existing content field keeps older plain-text records
// compatible without a database change. Never render stored content as HTML.
export const richPrefix = 'worksheet:rich:v1:';
const checklistPrefix = 'worksheet:check:v1:';
const compactChecklistPrefix = 'worksheet:check:v2:';
// Compact rich nodes keep completion within the existing database text limit.
function packNode(node: RichNode): unknown[] {
  const packed: unknown[] = [node.type, node.text ?? null, node.attrs ?? null, node.marks ?? null, node.content?.map(packNode) ?? null];
  while (packed.at(-1) === null) packed.pop();
  return packed;
}
function unpackNode(value: unknown, depth = 0): RichNode {
  if (!Array.isArray(value) || typeof value[0] !== 'string' || depth >= 24) throw new Error('Invalid checklist');
  const [type, text, attrs, marks, children] = value;
  return { type, ...(text != null ? { text } : {}), ...(attrs != null ? { attrs } : {}), ...(marks != null ? { marks } : {}), ...(children != null ? { content: children.map((child: unknown) => unpackNode(child, depth + 1)) } : {}) };
}
export function checklistContent(value: string): { content: string; completed?: number[] } {
  if (value.startsWith(compactChecklistPrefix)) {
    try {
      const [completed, packed] = JSON.parse(value.slice(compactChecklistPrefix.length));
      const doc = unpackNode(packed);
      if (doc.type === 'doc' && Array.isArray(completed) && completed.every(index => Number.isSafeInteger(index) && index >= 0)) return { content: richPrefix + JSON.stringify(doc), completed };
    } catch { /* Invalid records remain visible as literal text. */ }
  }
  if (value.startsWith(checklistPrefix)) {
    try {
      const [completed, content] = JSON.parse(value.slice(checklistPrefix.length));
      if (typeof content === 'string' && Array.isArray(completed) && completed.every(index => Number.isSafeInteger(index) && index >= 0)) return { content, completed };
    } catch { /* Invalid records remain visible as literal text. */ }
  }
  return { content: value };
}
export function serializeChecklist(value: string, completed: number[]): string {
  const { content } = checklistContent(value);
  if (content.startsWith(richPrefix)) return compactChecklistPrefix + JSON.stringify([completed, packNode(richDocument(content))]);
  return checklistPrefix + JSON.stringify([completed, content]);
}
export function completedChecklistLines(entry: Entry): number[] {
  return checklistContent(entry.content).completed ?? entry.completed_lines ?? [];
}
export function prioritiseProgress(entries: Entry[]) {
  let total = 0, completed = 0;
  for (const entry of entries) {
    if (entry.kind !== 'prioritise') continue;
    const lines = checklistLines(entry.content);
    const checked = new Set(completedChecklistLines(entry));
    total += lines.length;
    completed += lines.filter((_, index) => checked.has(index)).length;
  }
  return { total, completed, pending: total - completed };
}
export type RichNode = { type: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string; attrs?: Record<string, unknown> }[]; content?: RichNode[] };
export function richDocument(value: string): RichNode {
  value = checklistContent(value).content;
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
export function contentText(value: string): string {
  value = checklistContent(value).content;
  return value.startsWith(richPrefix) ? documentText(richDocument(value)) : value;
}
export function serializeRichText(doc: RichNode): string {
  const text = documentText(doc);
  if (!text.trim()) return '';
  const formatted = (node: RichNode): boolean => !!node.marks?.length || !['doc', 'paragraph', 'text', 'hardBreak'].includes(node.type) || !!node.content?.some(formatted);
  return formatted(doc) ? richPrefix + JSON.stringify(doc) : text;
}
export function contentFits(value: string, limit: number): boolean { return value.length <= limit; }

// Use logical lines, not visual wrapping, so long items remain a single task.
export function checklistLines(value: string): RichNode[] {
  const lines: RichNode[] = [];
  function visit(node: RichNode) {
    if (['paragraph', 'heading', 'codeBlock'].includes(node.type)) {
      let inline: RichNode[] = [];
      const flush = () => {
        const line = { ...node, content: inline };
        if (documentText(line).trim()) lines.push(line);
        inline = [];
      };
      for (const child of node.content || []) {
        if (child.type === 'hardBreak') flush();
        else if (child.type === 'text') {
          (child.text || '').split(/\r?\n/).forEach((text, index) => {
            if (index) flush();
            if (text) inline.push({ ...child, text });
          });
        } else inline.push(child);
      }
      flush();
    } else (node.content || []).forEach(visit);
  }
  visit(richDocument(value.replace(/\r\n?/g, '\n')));
  return lines;
}

export function retainedCompletedLines(before: string, after: string, completed: number[] = []): number[] {
  const remaining = checklistLines(before).map((line, index) => ({ text: documentText(line), done: completed.includes(index) }));
  return checklistLines(after).flatMap((line, index) => {
    const match = remaining.findIndex(previous => previous.text === documentText(line));
    return match >= 0 && remaining.splice(match, 1)[0].done ? [index] : [];
  });
}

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
