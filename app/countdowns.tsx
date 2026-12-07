'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { dateLabel } from '@/lib/dates';
import { countdownLabel, upcomingCountdowns, validCountdownDate, type Countdown, type CountdownView } from '@/lib/countdowns';
import type { getSupabaseBrowserClient } from '@/lib/supabase';

type Draft = { id?: string; title: string; target_date: string; show_on_home: boolean };
type Props = { client: NonNullable<ReturnType<typeof getSupabaseBrowserClient>>; owner: string; view: 'Home' | 'Calendar' | 'Settings'; current: string; selectedDate: string; mode: CountdownView };
const migrationMessage = 'Countdowns are not connected yet. Apply migration 202612070004_countdowns.sql when you are ready. Your existing worksheets are available.';
function errorMessage(error: unknown): string { return error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Unable to save countdowns. Please try again.'; }

export default function Countdowns({ client, owner, view, current, selectedDate, mode }: Props) {
  const [rows, setRows] = useState<Countdown[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [detail, setDetail] = useState<Countdown | null>(null);
  const [removing, setRemoving] = useState<Countdown | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const requestId = useRef(0);
  const headingId = useId();
  const titleId = useId();
  const dateId = useId();

  async function read() {
    const result: Countdown[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error: readError } = await client.from('countdowns').select('*').eq('user_id', owner).order('target_date').order('id').range(offset, offset + 499);
      if (readError) throw readError;
      result.push(...data);
      if (data.length < 500) return result;
    }
  }
  async function load() {
    const request = ++requestId.current;
    setLoading(true); setError('');
    try { const data = await read(); if (request === requestId.current) { setRows(data); setMissing(false); } }
    catch (failure) {
      if (request !== requestId.current) return;
      if (failure && typeof failure === 'object' && 'code' in failure && ['42P01', 'PGRST205'].includes(String(failure.code))) setMissing(true);
      else setError(errorMessage(failure));
    } finally { if (request === requestId.current) setLoading(false); }
  }
  useEffect(() => {
    setRows([]); void load();
    return () => { requestId.current++; };
    // Each page has one countdown surface; re-read on account/page entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, owner]);

  const open = !!(draft || detail || removing);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);

  function close() { if (lock.current) return; setDraft(null); setDetail(null); setRemoving(null); }
  function add() { setError(''); setNotice(''); setDraft({ title: '', target_date: selectedDate || current, show_on_home: false }); }
  function edit(row: Countdown) { setError(''); setDetail(null); setDraft({ ...row }); }
  async function mutate(action: () => Promise<void>, success: string) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setNotice('');
    try {
      await action();
      setDraft(null); setRemoving(null); setNotice(success);
      try { setRows(await read()); setMissing(false); }
      catch { setError('Your countdown was saved, but the list could not refresh. Please reload countdowns.'); }
    } catch (failure) { setError(errorMessage(failure)); }
    finally { lock.current = false; setBusy(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || !draft.title.trim() || draft.title.trim().length > 120 || !validCountdownDate(draft.target_date) || missing) return;
    const changes = { title: draft.title.trim(), target_date: draft.target_date, show_on_home: draft.show_on_home };
    await mutate(async () => {
      const result = draft.id
        ? await client.from('countdowns').update(changes).eq('id', draft.id).eq('user_id', owner).select('id').single()
        : await client.from('countdowns').insert({ ...changes, user_id: owner }).select('id').single();
      if (result.error) throw result.error;
    }, draft.id ? 'Countdown updated.' : 'Countdown added.');
  }
  const upcoming = upcomingCountdowns(rows, current);
  const visible = view === 'Home' ? upcomingCountdowns(rows, current, true) : upcoming;
  const ended = rows.filter(row => row.target_date < current).sort((a, b) => b.target_date.localeCompare(a.target_date) || a.title.localeCompare(b.title));
  function chip(row: Countdown) {
    return <button className="countdown-chip" onClick={() => { setError(''); setDetail(row); }}><span className="countdown-chip-title">{row.title}</span><span className="countdown-time">{countdownLabel(row.target_date, current, view === 'Calendar' ? mode : 'Day')}</span></button>;
  }
  function managed(row: Countdown) {
    return <li key={row.id} className="countdown-row"><div><strong>{row.title}</strong><span className="countdown-row-date">{dateLabel(row.target_date)} · {countdownLabel(row.target_date, current, 'Day')}{row.show_on_home && row.target_date >= current ? ' · On Home' : ''}</span></div><div className="row"><button disabled={busy} onClick={() => edit(row)} aria-label={`Edit countdown: ${row.title}`}>Edit</button><button className="danger" disabled={busy} onClick={() => { setError(''); setRemoving(row); }} aria-label={`Remove countdown: ${row.title}`}>Remove</button></div></li>;
  }
  const feedback = <>{error && <div className="error" role="alert"><p>{error}</p>{!open && <button disabled={loading || busy} onClick={load}>Reload countdowns</button>}</div>}{notice && <p className="notice" role="status">{notice}</p>}</>;

  return <div className={`countdowns countdowns-${view.toLowerCase()}`}>
    {view === 'Settings' && <section className="card countdown-settings" aria-label="Countdowns"><div className="row"><div><p className="eyebrow">A LITTLE LOOK AHEAD</p><h2>Countdowns</h2></div><button disabled={loading || busy} onClick={add}>Add countdown</button></div><p className="muted">Dates to look forward to. Home visibility starts off.</p>{loading ? <p role="status">Loading countdowns…</p> : missing ? <p role="status">{migrationMessage} <button onClick={load}>Reload countdowns</button></p> : <><h3>Upcoming <span className="muted">({upcoming.length})</span></h3>{upcoming.length ? <ul className="countdown-list">{upcoming.map(managed)}</ul> : <p className="muted">No upcoming countdowns.</p>}<h3>Ended <span className="muted">({ended.length})</span></h3>{ended.length ? <ul className="countdown-list">{ended.map(managed)}</ul> : <p className="muted">No ended countdowns.</p>}</>}{!open && feedback}</section>}
    {view === 'Home' && visible.length > 0 && <section className="card upcoming-card" aria-label="Upcoming countdowns"><div className="row"><h2>Upcoming</h2><Link href="/settings#countdowns">Manage</Link></div><ul className="countdown-list">{visible.map(row => <li key={row.id}>{chip(row)}</li>)}</ul></section>}
    {view === 'Calendar' && <>
      <div className="countdown-calendar-heading row">{visible.length > 0 && <h2>Upcoming</h2>}<details className="countdown-popover"><summary aria-label="Calendar menu">•••</summary><div className="countdown-popup"><button disabled={loading || busy} onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); add(); }}>Add countdown</button><Link href="/settings#countdowns">Manage countdowns</Link></div></details></div>
      {visible.length > 0 && <ul className="calendar-countdown-grid" aria-label="Upcoming countdowns">{visible.map(row => <li key={row.id}><button className="countdown-card" onClick={() => { setError(''); setDetail(row); }}><span className="countdown-card-title">{row.title}</span><CountdownCardTime label={countdownLabel(row.target_date, current, mode)} /><span className="countdown-card-date">{dateLabel(row.target_date)}</span></button></li>)}</ul>}
      {!open && feedback}
    </>}
    {view === 'Home' && !open && feedback}
    <dialog ref={dialog} className="countdown-dialog" aria-labelledby={headingId} onCancel={event => { event.preventDefault(); close(); }} onClose={close}>
      {draft ? <form className="stack" onSubmit={save}><h2 id={headingId}>{draft.id ? 'Edit countdown' : 'Add countdown'}</h2><fieldset className="stack" disabled={busy}><label htmlFor={titleId}>Title<input id={titleId} autoFocus required maxLength={120} value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} /></label><label htmlFor={dateId}>Target date<input id={dateId} type="date" min="0001-01-01" max="9999-12-31" required value={draft.target_date} onChange={event => setDraft({ ...draft, target_date: event.target.value })} /></label><label className="check"><input type="checkbox" checked={draft.show_on_home} onChange={event => setDraft({ ...draft, show_on_home: event.target.checked })} />Show on Home</label><p className="muted">Uses today in Asia/Kuala_Lumpur. Past dates stay in Settings as Ended.</p>{missing && <p role="status">{migrationMessage}</p>}<div className="row actions"><button type="button" onClick={close}>Cancel</button><button className="primary" disabled={missing || !draft.title.trim() || !validCountdownDate(draft.target_date)}>{busy ? 'Saving…' : 'Save countdown'}</button></div></fieldset></form> : detail ? <><h2 id={headingId}>{detail.title}</h2><p className="countdown-detail-time">{countdownLabel(detail.target_date, current, view === 'Calendar' ? mode : 'Day')}</p><p>Target date: <time dateTime={detail.target_date}>{dateLabel(detail.target_date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</time></p><div className="row actions"><button onClick={close}>Close</button><button onClick={() => edit(detail)}>Edit</button></div></> : removing ? <><h2 id={headingId}>Remove countdown?</h2><p>Remove “{removing.title}”? This cannot be undone.</p><div className="row actions"><button disabled={busy} onClick={close}>Keep countdown</button><button className="danger" disabled={busy} onClick={() => mutate(async () => { const { error: deleteError } = await client.from('countdowns').delete().eq('id', removing.id).eq('user_id', owner).select('id').single(); if (deleteError) throw deleteError; }, 'Countdown removed.')}>{busy ? 'Removing…' : 'Remove countdown'}</button></div></> : null}
      {open && feedback}
    </dialog>
  </div>;
}

// Keep the leading unit and the remainder on deliberate, readable lines.
function CountdownCardTime({ label }: { label: string }) {
  const units = label.match(/\d+ (?:months?|weeks?|days?)/g);
  if (!units) return <span className="countdown-card-time"><span className="countdown-card-primary">{label}</span></span>;
  return <span className="countdown-card-time"><span className="countdown-card-primary">{units[0]}</span>{' '}<span className="countdown-card-remainder">{units.slice(1).join(' ')}{units.length > 1 ? ' ' : ''}left</span></span>;
}
