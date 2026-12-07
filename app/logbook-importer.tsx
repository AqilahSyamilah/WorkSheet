'use client';

import { useRef, useState } from 'react';
import type { Project } from '@/lib/model';
import { dateLabel } from '@/lib/dates';
import { mapLogbook, matchProject, MAX_CSV_BYTES, MAX_IMPORT_BODY, parseLogbookCsv, projectNames, suggestColumns, type ColumnMap, type CsvTable, type DateFormat, type ImportField, type ImportResult } from '@/lib/logbook-import';

const fields: [ImportField, string][] = [['date', 'Date'], ['content', 'Work Log'], ['project', 'Project'], ['prioritise', 'Prioritise'], ['next_step', 'Next Step']];
type Preview = ReturnType<typeof mapLogbook>;

export default function LogbookImporter({ projects, existingDates, onImported }: { projects: Project[]; existingDates: string[]; onImported: () => Promise<void> }) {
  const [table, setTable] = useState<CsvTable | null>(null);
  const [filename, setFilename] = useState('');
  const [columns, setColumns] = useState<ColumnMap>({ date: '', content: '', project: '', prioritise: '', next_step: '' });
  const [format, setFormat] = useState<DateFormat>('auto');
  const [defaultProject, setDefaultProject] = useState('');
  const [matches, setMatches] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);

  function clear() {
    setTable(null); setFilename(''); setPreview(null); setResult(null); setError(''); setMatches({}); setFormat('auto'); setDefaultProject('');
    if (fileInput.current) fileInput.current.value = '';
  }
  const unknown = table ? projectNames(table, columns).filter(name => !matchProject(name, projects)) : [];
  const unresolved = unknown.some(name => !Object.hasOwn(matches, name) || !matches[name]);
  async function upload(file?: File) {
    if (!file) return;
    clear(); setBusy(true);
    try {
      if (file.size > MAX_CSV_BYTES) throw new Error('Choose a CSV smaller than 2 MB.');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      const parsed = parseLogbookCsv(text);
      setTable(parsed); setFilename(file.name); setColumns(suggestColumns(parsed.headers));
    } catch (failure) { setError(failure instanceof TypeError ? 'Export the file as CSV UTF-8 in Excel, then try again.' : failure instanceof Error ? failure.message : 'Unable to read this CSV.'); }
    finally { setBusy(false); }
  }
  async function confirm() {
    if (!preview?.rows.length || submitting.current) return;
    const body = JSON.stringify({ confirmed: true, rows: preview.rows });
    if (new TextEncoder().encode(body).length > MAX_IMPORT_BODY) { setError('This mapped import is too large. Split it into smaller CSV files.'); return; }
    submitting.current = true; setBusy(true); setError('');
    try {
      const response = await fetch('/api/import-logbook', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to save this import. You can safely retry.');
      setResult({ ...data, rejected: data.rejected + preview.issues.length, rejections: [...preview.issues, ...data.rejections] });
      setPreview(null); setTable(null); setFilename(''); setMatches({});
      if (fileInput.current) fileInput.current.value = '';
      try { await onImported(); } catch { setError('Import saved. Refresh Worksheet to load the updated logs.'); }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to save this import. You can safely retry.'); }
    finally { submitting.current = false; setBusy(false); }
  }
  const groups = new Map<string, Preview['rows']>();
  preview?.rows.forEach(row => groups.set(row.date, [...(groups.get(row.date) || []), row]));

  return <section className="card import-logbook" aria-label="Import logbook">
    <p className="eyebrow">BRING YOUR NOTES ALONG</p><h2>Import logbook</h2>
    <p className="muted">Upload a CSV, match the columns, then review by date. Nothing is saved until you confirm.</p>
    {error && <p className="error" role="alert">{error}</p>}
    {!result && !preview && <div className="stack"><label>CSV file<input ref={fileInput} type="file" accept=".csv,text/csv" disabled={busy} onChange={event => void upload(event.target.files?.[0])} /></label><small>Excel: Save as CSV UTF-8. Up to 2 MB and 1,000 data rows. Files are parsed locally with Papa Parse, without AI, and are never stored.</small></div>}
    {table && !preview && <form className="import-mapping stack" onSubmit={event => {
      event.preventDefault(); setError('');
      try { setPreview(mapLogbook(table, columns, format, projects, defaultProject, matches)); }
      catch (failure) { setError(failure instanceof Error ? failure.message : 'Check the column mapping.'); }
    }}>
      <p><strong>{filename}</strong> · {table.rows.length} CSV rows</p>
      <fieldset className="filters" disabled={busy}><legend>Match columns</legend>{fields.map(([field, label]) => <label key={field}>{label}{field === 'date' || field === 'content' ? ' (required)' : ' (optional)'}<select aria-label={`${label} column`} value={columns[field]} required={field === 'date' || field === 'content'} onChange={event => { setColumns({ ...columns, [field]: event.target.value }); setMatches({}); }}><option value="">{field === 'date' || field === 'content' ? 'Choose column' : 'Not mapped'}</option>{table.headers.map((header, index) => <option key={index} value={index}>{header.trim() || 'Untitled'} (column {index + 1})</option>)}</select></label>)}</fieldset>
      <div className="filters"><label>Date format<select value={format} onChange={event => setFormat(event.target.value as DateFormat)}><option value="auto">Detect unambiguous dates only</option><option value="DMY">Day / month / year (31/12/2026)</option><option value="MDY">Month / day / year (12/31/2026)</option><option value="YMD">Year / month / day (2026/12/31)</option></select></label><label>Default project for blank Project cells<select value={defaultProject} onChange={event => setDefaultProject(event.target.value)}><option value="">Unassigned</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label></div>
      <small>ISO dates (YYYY-MM-DD) are always accepted. Choose a format for ambiguous dates such as 07/12/2026. Blank project cells use the default; named projects use the matches below.</small>
      {unknown.length > 0 && <fieldset className="stack import-project-matches"><legend>Match unknown projects</legend><p className="muted">These names do not match an existing project. Choose a project or explicitly leave each unassigned.</p>{unknown.map(name => <label key={name}>{name}<select aria-label={`Match project: ${name}`} required value={Object.hasOwn(matches, name) ? matches[name] : ''} onChange={event => setMatches({ ...matches, [name]: event.target.value })}><option value="">Choose a match</option><option value="__unassigned">Leave unassigned</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>)}</fieldset>}
      <details className="import-source"><summary>View source columns (first 3 rows)</summary><div className="import-table-wrap" role="region" aria-label="CSV source sample" tabIndex={0}><table><thead><tr>{table.headers.map((header, index) => <th key={index}>{header || `Column ${index + 1}`}</th>)}</tr></thead><tbody>{table.rows.slice(0, 3).map(row => <tr key={row.row_number}>{row.values.map((value, index) => <td key={index}><pre>{value}</pre></td>)}</tr>)}</tbody></table></div></details>
      <div className="row actions"><button type="button" disabled={busy} onClick={clear}>Cancel import</button><button className="primary" disabled={busy || unresolved}>Preview import</button></div>
    </form>}
    {preview && <div className="import-preview stack"><h3>Review import</h3><p>{preview.rows.length} valid CSV rows across {groups.size} dates. Exact duplicates will be skipped when saved. Each mapped cell becomes one entry; its wording and line breaks stay intact.</p><small>CSV row numbers refer to the record’s starting line, including lines inside quoted fields.</small>
      {preview.issues.length > 0 && <ImportIssues issues={preview.issues} />}
      <div className="import-preview-groups">{[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([day, rows]) => <section className="import-date-group" key={day}><h4>{dateLabel(day)}</h4><p className="muted">{existingDates.includes(day) ? 'Append to existing worksheet' : 'Create worksheet'} · {rows.length} work {rows.length === 1 ? 'update' : 'updates'}</p>{rows.map(row => <article className="import-preview-row" key={row.row_number}><small>CSV row {row.row_number} · {projects.find(project => project.id === row.project_id)?.name || 'Unassigned'}</small><h5>Work Log</h5><pre>{row.content}</pre>{row.prioritise.trim() && <><h5>Prioritise</h5><pre>{row.prioritise}</pre></>}{row.next_step.trim() && <><h5>Next Step</h5><pre>{row.next_step}</pre></>}</article>)}</section>)}</div>
      <p className="import-confirm-note">Confirm to append only these mapped entries. Existing logs and projects stay in place.{preview.issues.length > 0 && ` ${preview.issues.length} rejected CSV rows will not be saved.`}</p>
      <div className="row actions"><button disabled={busy} onClick={() => { setPreview(null); setError(''); }}>Change mapping</button><button disabled={busy} onClick={clear}>Cancel import</button><button className="primary" disabled={busy || !preview.rows.length} onClick={confirm}>{busy ? 'Importing…' : `Confirm import (${preview.rows.length} ${preview.rows.length === 1 ? 'row' : 'rows'})`}</button></div>
    </div>}
    {result && <div className="import-result stack"><h3>Import complete</h3><p className="notice" role="status">{result.added} {result.added === 1 ? 'entry' : 'entries'} added · {result.skipped} duplicate {result.skipped === 1 ? 'entry' : 'entries'} skipped · {result.rejected} CSV {result.rejected === 1 ? 'row' : 'rows'} rejected.</p>{result.rejections.length > 0 && <ImportIssues issues={result.rejections} />}<p className="muted">Your imported entries are available in Worksheets and Calendar search. Re-importing the same mapped entries safely skips duplicates.</p><div><button disabled={busy} onClick={clear}>Import another CSV</button></div></div>}
  </section>;
}

function ImportIssues({ issues }: { issues: { row_number: number; message: string }[] }) {
  return <details open className="import-issues"><summary>{issues.length} rejected CSV {issues.length === 1 ? 'row' : 'rows'}</summary><ul>{issues.map((issue, index) => <li key={index}>CSV row {issue.row_number}: {issue.message}</li>)}</ul></details>;
}
