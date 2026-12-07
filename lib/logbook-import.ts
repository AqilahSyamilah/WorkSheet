import Papa from 'papaparse';

export const MAX_CSV_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 1000;
export const MAX_IMPORT_BODY = 3 * 1024 * 1024;
export type DateFormat = 'auto' | 'DMY' | 'MDY' | 'YMD';
export type ImportField = 'date' | 'content' | 'project' | 'prioritise' | 'next_step';
export type ColumnMap = Record<ImportField, string>;
export type CsvRow = { row_number: number; values: string[] };
export type CsvTable = { headers: string[]; rows: CsvRow[] };
export type ImportRow = { row_number: number; date: string; content: string; project_id: string | null; prioritise: string; next_step: string };
export type ImportIssue = { row_number: number; message: string };
export type ImportResult = { added: number; skipped: number; rejected: number; rejections: ImportIssue[] };
type ProjectChoice = { id: string; name: string };

export function parseLogbookCsv(source: string): CsvTable {
  if (new TextEncoder().encode(source).length > MAX_CSV_BYTES) throw new Error('Choose a CSV smaller than 2 MB.');
  const text = source.replace(/^\uFEFF/, '');
  const records: CsvRow[] = [];
  let cursor = 0, line = 1;
  Papa.parse<string[]>(text, {
    skipEmptyLines: false,
    step(result, parser) {
      if (result.errors.some(error => error.type === 'Quotes')) throw new Error(`CSV row ${line}: invalid quoted field. Check the CSV export.`);
      const values = result.data;
      if (values.some(value => value.trim() !== '')) records.push({ row_number: line, values });
      line += (text.slice(cursor, result.meta.cursor).match(/\r\n|\r|\n/g) || []).length;
      cursor = result.meta.cursor;
      if (records.length > MAX_IMPORT_ROWS + 1) { parser.abort(); throw new Error('Import up to 1,000 data rows at a time.'); }
    },
  });
  const header = records.shift();
  if (!header || !records.length) throw new Error('Include a header row and at least one data row.');
  if (header.values.length > 100) throw new Error('Use a CSV with no more than 100 columns.');
  return { headers: header.values, rows: records };
}

export function suggestColumns(headers: string[]): ColumnMap {
  const aliases: Record<ImportField, string[]> = { date: ['date', 'workdate'], content: ['worklog', 'activity', 'update', 'description'], project: ['project', 'projectname'], prioritise: ['prioritise', 'prioritize', 'priority'], next_step: ['nextstep', 'nextsteps'] };
  return Object.fromEntries(Object.entries(aliases).map(([field, names]) => {
    const index = headers.findIndex(header => names.includes(header.trim().toLowerCase().replace(/[^a-z]/g, '')));
    return [field, index === -1 ? '' : String(index)];
  })) as ColumnMap;
}

export function validImportDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= '0001-01-01' && value <= '9999-12-31' && !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;
}

export function parseImportDate(value: string, format: DateFormat): string {
  const text = value.trim();
  const parts = text.match(/^(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})$/);
  if (!parts) throw new Error('Invalid date. Use a date with a four-digit year.');
  let year: string, month: string, day: string;
  if (parts[1].length === 4) { [, year, month, day] = parts; }
  else {
    if (parts[3].length !== 4 || format === 'YMD') throw new Error('Invalid date. Expected year-month-day.');
    let order = format;
    if (order === 'auto') {
      if (+parts[1] > 12) order = 'DMY';
      else if (+parts[2] > 12) order = 'MDY';
      else if (parts[1] === parts[2] || +parts[1] === +parts[2]) order = 'DMY';
      else throw new Error('Ambiguous date. Choose day/month/year or month/day/year.');
    }
    year = parts[3]; month = order === 'DMY' ? parts[2] : parts[1]; day = order === 'DMY' ? parts[1] : parts[2];
  }
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  if (!validImportDate(date)) throw new Error('Invalid calendar date.');
  return date;
}

export function projectNames(table: CsvTable, columns: ColumnMap): string[] {
  return columns.project === '' ? [] : [...new Set(table.rows.map(row => (row.values[+columns.project] || '').trim()).filter(Boolean))];
}
export function matchProject(name: string, projects: ProjectChoice[]): string | undefined {
  const matches = projects.filter(project => project.name.trim().toLocaleLowerCase() === name.trim().toLocaleLowerCase());
  return matches.length === 1 ? matches[0].id : undefined;
}

// Literal CSV text must never accidentally be interpreted as a rich-text record.
export function encodeImportText(text: string): string {
  const prefix = 'worksheet:rich:v1:';
  return text.startsWith(prefix) ? prefix + JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }) : text;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validateImportRows(input: unknown, allowedProjects: Set<string>): { rows: ImportRow[]; issues: ImportIssue[] } {
  if (!Array.isArray(input) || !input.length || input.length > MAX_IMPORT_ROWS) throw new Error('Provide between 1 and 1,000 mapped CSV rows.');
  const rows: ImportRow[] = [], issues: ImportIssue[] = [];
  const seenRows = new Set<number>();
  for (const [index, value] of input.entries()) {
    const row = value && typeof value === 'object' ? value : {};
    const number = Number.isSafeInteger(row.row_number) && row.row_number > 0 && row.row_number <= 1000000 ? row.row_number : index + 2;
    try {
      if (number !== row.row_number || seenRows.has(number)) throw new Error('Invalid or repeated CSV row number.');
      seenRows.add(number);
      if (typeof row.date !== 'string' || !validImportDate(row.date)) throw new Error('Invalid calendar date.');
      for (const [field, limit] of [['content', 4000], ['prioritise', 1000], ['next_step', 1000]] as const) {
        if (typeof row[field] !== 'string' || row[field].includes('\0') || encodeImportText(row[field]).length > limit) throw new Error(`${field === 'content' ? 'Work Log' : field === 'prioritise' ? 'Prioritise' : 'Next Step'} must be text up to ${limit} characters without null characters.`);
      }
      if (!row.content.trim()) throw new Error('Work Log is required.');
      if (row.project_id !== null && (typeof row.project_id !== 'string' || !uuid.test(row.project_id) || !allowedProjects.has(row.project_id))) throw new Error('Choose one of your existing projects or leave unassigned.');
      rows.push({ row_number: number, date: row.date, content: row.content, project_id: row.project_id, prioritise: row.prioritise, next_step: row.next_step });
    } catch (error) { issues.push({ row_number: number, message: error instanceof Error ? error.message : 'Invalid row.' }); }
  }
  return { rows, issues };
}

export function mapLogbook(table: CsvTable, columns: ColumnMap, format: DateFormat, projects: ProjectChoice[], defaultProject: string, matches: Record<string, string>) {
  if (columns.date === '' || columns.content === '') throw new Error('Map both Date and Work Log.');
  const selected = Object.values(columns).filter(value => value !== '');
  if (new Set(selected).size !== selected.length || selected.some(value => !/^\d+$/.test(value) || +value >= table.headers.length)) throw new Error('Use a different valid column for each field.');
  const candidates: ImportRow[] = [], issues: ImportIssue[] = [];
  for (const row of table.rows) {
    try {
      if (row.values.length !== table.headers.length) throw new Error(`Expected ${table.headers.length} columns, found ${row.values.length}.`);
      const field = (key: ImportField) => columns[key] === '' ? '' : row.values[+columns[key]];
      const name = field('project').trim();
      const project = name ? matchProject(name, projects) ?? (Object.hasOwn(matches, name) ? matches[name] : undefined) : defaultProject || '__unassigned';
      if (project === undefined || project === '') throw new Error(`Choose a match for project “${name}” or leave it unassigned.`);
      candidates.push({ row_number: row.row_number, date: parseImportDate(field('date'), format), content: field('content'), project_id: project === '__unassigned' ? null : project, prioritise: field('prioritise'), next_step: field('next_step') });
    } catch (error) { issues.push({ row_number: row.row_number, message: error instanceof Error ? error.message : 'Invalid row.' }); }
  }
  const checked = candidates.length ? validateImportRows(candidates, new Set(projects.map(project => project.id))) : { rows: [], issues: [] };
  return { rows: checked.rows, issues: [...issues, ...checked.issues].sort((a, b) => a.row_number - b.row_number) };
}
