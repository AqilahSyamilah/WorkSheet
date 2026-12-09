'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import NavigationFeedback from './navigation-feedback';
import Countdowns from './countdowns';
import Notes from './notes';
import PriorityReminder from './priority-reminder';
import LogbookImporter from './logbook-importer';
import RichTextEditor from './rich-text-editor';
import RichContent from './rich-content';
import { checklistContent, completedChecklistLines, contentFits, contentText, prioritiseProgress, retainedCompletedLines, serializeChecklist } from '@/lib/model';
import { GardenArt, Icon } from './design';
import DailyEditor, { type DailyDraft } from './daily-editor';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { getSupabaseBrowserClient } from '@/lib/supabase';
import { dateLabel, monday, monthDays, shift, shiftMonth, today, timeGreeting, greetingName } from '@/lib/dates';
import { emptyRecords, palette, projectShares, searchWorksheets, type Entry, type Project, type Records, type Worksheet } from '@/lib/model';

type View = 'Home' | 'Calendar' | 'Worksheets' | 'Notes' | 'Settings';
type Mode = 'Month' | 'Week' | 'Day';
const paths = { Home: '/', Calendar: '/calendar', Worksheets: '/worksheets', Notes: '/notes', Settings: '/settings' };
const introductions = {
  Home: 'A little perspective on everything you have been doing.',
  Calendar: 'Find the thread. Revisit a day, a project, or a thought.',
  Worksheets: 'One day at a time. Get it out of your head and keep it here.',
  Notes: 'A little space to think, connect, and make room for what comes next.',
  Settings: 'Your projects, your preferences, your pace.',
};
const sectionNumbers = { Home: '01', Calendar: '02', Worksheets: '03', Notes: '04', Settings: '05' };
function displayColor(color?: string | null) {
  return !color || ['#385b70', '#52636b'].includes(color.toLowerCase()) ? '#a64b35' : color;
}

export default function WorksheetApp() {
  const pathname = usePathname();
  const requestedDate = useSearchParams().get('date');
  const requestedSection = useSearchParams().get('section');
  const view: View = pathname === '/calendar' ? 'Calendar' : pathname === '/worksheets' ? 'Worksheets' : pathname === '/settings' ? 'Settings' : pathname === '/notes' ? 'Notes' : 'Home';
  const routeKey = `${pathname}:${requestedDate || ''}:${requestedSection || ''}`;
  const previousRoute = useRef('');
  const [client] = useState(getSupabaseBrowserClient);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [clock, setClock] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setClock(new Date());
    tick();
    const timer = window.setInterval(tick, 60000);
    window.addEventListener('focus', tick);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', tick); };
  }, []);
  const [records, setRecords] = useState<Records>(emptyRecords);
  const [loaded, setLoaded] = useState(false);
  const [date, setDate] = useState('');
  const [anchor, setAnchor] = useState('');
  const [mode, setMode] = useState<Mode>('Month');
  const [query, setQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [allTime, setAllTime] = useState(false);
  const [defaultView, setDefaultView] = useState<Mode>('Month');
  const [period, setPeriod] = useState('month');
  const [searchOpen, setSearchOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [history, setHistory] = useState('');
  const [activeSection, setActiveSection] = useState<'auto' | 'daily' | 'prioritise' | 'next_step' | null>('auto');
  const [editor, setEditor] = useState<{ create: boolean; returnDate: string } | null>(null);
  const [selectingLogs, setSelectingLogs] = useState(false);
  const [selectedLogs, setSelectedLogs] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  function cancelSelection() { setSelectingLogs(false); setSelectedLogs([]); setConfirmDelete(false); }
  const closeButton = useRef<HTMLButtonElement>(null);
  const selectedButton = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const lock = useRef(false);
  const selectedSheet = records.worksheets.find(sheet => sheet.work_date === date);
  const hasDailyLogs = records.work_logs.some(log => log.worksheet_id === selectedSheet?.id);
  const expandedSection = activeSection === 'auto' ? (hasDailyLogs ? 'daily' : null) : activeSection;

  useEffect(() => {
    if (!client) { setReady(true); return; }
    let active = true;
    client.auth.getUser().then(({ data, error: authError }) => {
      if (!active) return;
      if (authError && authError.name !== 'AuthSessionMissingError') setError('Unable to verify your session. Please sign in again.');
      setUser(data.user); setReady(true);
    });
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (!session) { generation.current++; setRecords(emptyRecords()); setLoaded(false); }
      setUser(session?.user ?? null);
    });
    return () => { active = false; generation.current++; listener.subscription.unsubscribe(); };
  }, [client]);

  useEffect(() => {
    if (previousRoute.current === routeKey) return;
    previousRoute.current = routeKey;
    const valid = requestedDate && /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) && !Number.isNaN(Date.parse(`${requestedDate}T12:00:00Z`)) && new Date(`${requestedDate}T12:00:00Z`).toISOString().slice(0, 10) === requestedDate;
    const day = valid ? requestedDate : today();
    setDate(day); setAnchor(day);
    setMode(defaultView); setAllTime(period === 'all');
    setQuery(''); setProjectFilter(''); setFrom(''); setTo('');
    setSearchOpen(false); setDetailsOpen(false); setHistory('');
    setActiveSection(requestedSection === 'prioritise' ? 'prioritise' : 'auto'); setEditor(null); cancelSelection();
    setNotice('');
    // Tab-local controls reset on navigation. Authentication and saved records
    // stay in this shared layout, so changing tabs never opens the app again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, requestedDate, defaultView, period]);

  async function load(owner: string) {
    if (!client) return;
    const run = ++generation.current;
    async function table(name: keyof Records) {
      const rows: unknown[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error: readError } = await client!.from(name).select('*').eq('user_id', owner).order('id').range(offset, offset + 499);
        if (readError) throw readError;
        rows.push(...data);
        if (data.length < 500) return rows;
      }
    }
    const values = await Promise.all(['projects', 'worksheets', 'work_logs', 'worksheet_items'].map(name => table(name as keyof Records)));
    if (run !== generation.current) return;
    setRecords({ projects: (values[0] as Project[]).sort((a, b) => a.name.localeCompare(b.name)), worksheets: values[1] as Worksheet[], work_logs: (values[2] as Entry[]).sort((a, b) => a.created_at.localeCompare(b.created_at)), worksheet_items: (values[3] as Entry[]).sort((a, b) => a.created_at.localeCompare(b.created_at)) });
    setLoaded(true);
  }

  useEffect(() => {
    if (!user) return;
    setLoaded(false);
    try {
      const preferences = JSON.parse(localStorage.getItem(`worksheet-preferences:${user.id}`) || '{}');
      const calendarView: Mode = ['Month', 'Week', 'Day'].includes(preferences.calendarView) ? preferences.calendarView : 'Month';
      setDefaultView(calendarView); setMode(calendarView);
      setPeriod(preferences.period === 'all' ? 'all' : 'month'); setAllTime(preferences.period === 'all');
    } catch { setDefaultView('Month'); setMode('Month'); setPeriod('month'); setAllTime(false); }
    load(user.id).catch(e => setError(message(e)));
    // Only re-fetch when the signed-in account changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  function message(value: unknown) {
    if (value && typeof value === 'object' && 'message' in value) return String(value.message);
    return 'Unable to save your changes. Please try again.';
  }

  async function mutate(action: () => Promise<void>, success: string, refresh = true): Promise<boolean> {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setError(''); setNotice('');
    try {
      await action();
      setNotice(success);
      if (user && refresh) {
        try { await load(user.id); }
        catch (e) { setLoaded(false); setError(`Your change was saved, but the list could not refresh: ${message(e)} Use Reload saved data.`); }
      }
      return true;
    } catch (e) { setError(message(e)); return false; }
    finally { lock.current = false; setBusy(false); }
  }

  async function ensureWorksheet(): Promise<string> {
    const { error: writeError } = await client!.from('worksheets').upsert({ user_id: user!.id, work_date: date }, { onConflict: 'user_id,work_date', ignoreDuplicates: true });
    if (writeError) throw writeError;
    const { data, error: readError } = await client!.from('worksheets').select('id').eq('user_id', user!.id).eq('work_date', date).single();
    if (readError) throw readError;
    return data.id;
  }

  async function saveEntry(content: string, project: string, kind?: Entry['kind'], id?: string, completedLines?: number[]) {
    return mutate(async () => {
      const table = kind ? 'worksheet_items' : 'work_logs';
      const previous = records.worksheet_items.find(item => item.id === id);
      const completed = completedLines ?? retainedCompletedLines(previous?.content || '', content, previous ? completedChecklistLines(previous) : []);
      // Store completion in the existing content field; older databases have no completed_lines column.
      const savedContent = kind === 'prioritise' && (completed.length || previous?.completed_lines?.length || checklistContent(previous?.content || '').completed)
        ? serializeChecklist(content.trim(), completed) : content.trim();
      if (!contentFits(savedContent, kind ? 1000 : 4000)) throw new Error('This item is too long to save. Shorten it or move some lines to another item.');
      const changes = { content: savedContent, ...(kind ? { kind } : { project_id: project || null }) };
      const result = id
        ? await client!.from(table).update(changes).eq('id', id).eq('user_id', user!.id).select('id').single()
        : await client!.from(table).insert({ ...changes, user_id: user!.id, worksheet_id: await ensureWorksheet() }).select('id').single();
      if (result.error) throw result.error;
    }, id ? 'Changes saved.' : 'Item saved.');
  }

  async function deleteEntry(entry: Entry) {
    return mutate(async () => {
      const { error: deleteError } = await client!.from(entry.kind ? 'worksheet_items' : 'work_logs').delete().eq('id', entry.id).eq('user_id', user!.id).select('id').single();
      if (deleteError) throw deleteError;
    }, 'Item deleted.');
  }

  async function deleteSelectedLogs() {
    const worksheet = records.worksheets.find(row => row.work_date === date);
    const ids = records.work_logs.filter(row => row.worksheet_id === worksheet?.id && selectedLogs.includes(row.id)).map(row => row.id);
    if (!worksheet || !ids.length) return;
    const saved = await mutate(async () => {
      const { error: deleteError } = await client!.from('work_logs').delete().eq('user_id', user!.id).eq('worksheet_id', worksheet.id).in('id', ids).select('id');
      if (deleteError) throw deleteError;
    }, `${ids.length} work ${ids.length === 1 ? 'update' : 'updates'} deleted.`);
    if (saved) cancelSelection();
  }

  function tag(id?: string | null) {
    const project = records.projects.find(p => p.id === id);
    const color = displayColor(project?.color);
    return <span className="project-tag" style={{ color, backgroundColor: `${color}18` }}>{project?.name || 'Unassigned'}</span>;
  }

  function closeDetails() { if (!detailsOpen) return; setDetailsOpen(false); selectedButton.current?.focus(); }
  useEffect(() => {
    if (detailsOpen) closeButton.current?.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') closeDetails(); };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [detailsOpen, date]);

  function toggleSection(section: 'daily' | 'prioritise' | 'next_step', open: boolean) {
    setActiveSection(current => {
      // Native toggle also fires for programmatic opens. Keep the automatic
      // default until the user closes it or explicitly opens another card.
      if (current === 'auto' && section === 'daily' && open === hasDailyLogs) return current;
      return open ? section : current === section || current === 'auto' ? null : current;
    });
  }
  function pick(day: string) { cancelSelection(); setActiveSection('auto'); setDate(day); setNotice(''); if (view === 'Home' || (view === 'Calendar' && mode === 'Month')) setDetailsOpen(true); }
  function startNewLog() {
    cancelSelection();
    let day = date;
    while (records.worksheets.some(s => s.work_date === day && records.work_logs.some(l => l.worksheet_id === s.id))) day = shift(day, 1);
    setEditor({ create: true, returnDate: date }); setDate(day); setAnchor(day);
  }
  async function saveDaily(draft: DailyDraft) {
    const saved = await mutate(async () => {
      const { error: saveError } = await client!.rpc('save_daily_log', { p_work_date: draft.date, p_updates: draft.updates, p_prioritise: draft.prioritise, p_next_steps: draft.nextSteps, p_create: draft.create });
      if (saveError) throw saveError;
    }, 'Log saved.');
    if (saved) { setDate(draft.date); setAnchor(draft.date); setEditor(null); setActiveSection('daily'); }
    return saved;
  }
  function changePeriod(amount: number) {
    const next = mode === 'Month' ? shiftMonth(anchor, amount) : shift(date, amount * (mode === 'Week' ? 7 : 1));
    setAnchor(next); pick(next);
  }

  function calendar(compact = false, weekPicker = false) {
    const days = monthDays(anchor);
    const dots = view === 'Worksheets' || weekPicker;
    return <section className={`card calendar ${compact ? 'compact' : ''}`} aria-label="Calendar date picker">
      <div className="row sub"><h2>{dateLabel(anchor, { month: 'long', year: 'numeric' })}</h2><div className="row"><button type="button" aria-label="Previous period" onClick={() => { setAnchor(shiftMonth(anchor, -1)); if (weekPicker) setDate(shiftMonth(anchor, -1)); setDetailsOpen(false); }}>‹</button><button type="button" aria-label="Next period" onClick={() => { setAnchor(shiftMonth(anchor, 1)); if (weekPicker) setDate(shiftMonth(anchor, 1)); setDetailsOpen(false); }}>›</button></div></div>
      <div className="calendar-grid">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <span className="dayname" key={day}>{day}</span>)}
        {days.map(day => {
          const sheet = records.worksheets.find(s => s.work_date === day);
          const logs = records.work_logs.filter(l => l.worksheet_id === sheet?.id);
          const projects = [...new Set(logs.map(l => l.project_id))];
          return <button type="button" key={day} className={`${date === day ? 'selected' : ''} ${weekPicker && day >= monday(date) && day <= shift(monday(date), 6) ? 'in-week' : ''} ${day.slice(0, 7) !== anchor.slice(0, 7) ? 'outside' : ''}`} aria-label={`${dateLabel(day)}${logs.length ? `, ${logs.length} saved updates` : ''}${projects.length ? ', ' + projects.map(id => records.projects.find(p => p.id === id)?.name || 'Unassigned').join(', ') : ''}`} ref={date === day ? selectedButton : undefined} aria-expanded={view === 'Home' || (view === 'Calendar' && mode === 'Month') ? date === day && detailsOpen : undefined} aria-controls={view === 'Home' || (view === 'Calendar' && mode === 'Month') ? 'daily-details' : undefined} aria-pressed={date === day} aria-current={day === today() ? 'date' : undefined} onClick={() => { if (view === 'Worksheets' && !logs.length) setEditor({ create: true, returnDate: date }); pick(day); }}>
            <span>{Number(day.slice(-2))}</span><span className="calendar-projects">{projects.map((id, i) => dots ? <span key={id || i} className="project-dot" style={{ backgroundColor: displayColor(records.projects.find(p => p.id === id)?.color) }} /> : <span key={id || i}>{tag(id)}</span>)}{sheet && !logs.length && <small>Note</small>}</span>
          </button>;
        })}
      </div>
    </section>;
  }

  function summary(sheet: Worksheet, project = '') {
    const logs = records.work_logs.filter(l => l.worksheet_id === sheet.id && (!project || l.project_id === project));
    const items = records.worksheet_items.filter(l => l.worksheet_id === sheet.id);
    return <div className="line" key={sheet.id}><Link className="date-link" href={`/worksheets?date=${sheet.work_date}`}>{dateLabel(sheet.work_date)}</Link>{logs.map(log => <div className="text summary" key={log.id}>{tag(log.project_id)}<RichContent value={log.content} /></div>)}{items.map(item => <div className="text muted summary" key={item.id}><strong>{item.kind === 'prioritise' ? 'Prioritise' : 'Next Step'}:</strong><RichContent value={item.content} /></div>)}{!logs.length && !items.length && <p className="muted">No items yet.</p>}</div>;
  }

  function dayPreview(day: string, dismissible = false) {
    const sheet = records.worksheets.find(s => s.work_date === day);
    return <section id={dismissible ? 'daily-details' : undefined} className="card"><div className="row sub"><h2>{dateLabel(day)}</h2>{dismissible && <button ref={closeButton} aria-label="Close daily details" onClick={closeDetails}>Close</button>}</div>{sheet ? summary(sheet) : <p className="muted">Nothing logged for this date yet.</p>}<Link className="button primary" href={`/worksheets?date=${day}`}>Open worksheet</Link></section>;
  }

  if (!ready || !date) return <main className="sign-in"><p role="status">Opening Worksheet…</p></main>;
  if (!client) return <main className="sign-in"><h1>Worksheet</h1><section className="card"><h2>Connect your private workspace</h2><p>Add your Supabase URL and public key to <code>.env.local</code>, then restart the app.</p><p className="muted">The README includes the database and account setup steps.</p></section></main>;
  if (!user) return <main className="sign-in"><div className="sign-in-art"><GardenArt /></div><p className="eyebrow">A LITTLE SPACE FOR YOUR WORK</p><h1>Worksheet</h1><p className="muted">Good days, busy days, one-thing-at-a-time days.<br />Keep a little record of them here.</p><form className="card stack" onSubmit={async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    await mutate(async () => { const { error: signInError } = await client.auth.signInWithPassword({ email: String(form.get('email')).trim(), password: String(form.get('password')) }); if (signInError) throw signInError; }, 'Signed in.', false);
  }}><h2>Sign in</h2><label>Email<input autoComplete="username" name="email" type="email" required /></label><label>Password<input name="password" type="password" autoComplete="current-password" required /></label><button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button><small>Private account. New accounts are created by the owner.</small></form>{error && <p role="alert" className="error">{error}</p>}</main>;

  const sheet = records.worksheets.find(s => s.work_date === date);
  const dailyLogs = records.work_logs.filter(row => row.worksheet_id === sheet?.id);
  const shares = projectShares(records, allTime ? '' : anchor.slice(0, 7));
  const loggedSheets = records.worksheets.filter(s => records.work_logs.some(l => l.worksheet_id === s.id));
  const results = searchWorksheets(records, query, projectFilter, from, to);
  const searchActive = Boolean(query.trim() || projectFilter || from || to);
  const current = today(clock || new Date());
  const name = greetingName(user.user_metadata, user.email);
  const greeting = `${timeGreeting(clock || new Date())}${name ? ', ' + name : ''}.`;

  return <div className={`layout view-${view.toLowerCase()}`}><a className="skip-link" href="#main-content">Skip to content</a><aside className="app-sidebar"><Link href="/" className="brand"><span className="brand-mark"><Icon name="leaf" /></span>Worksheet<span className="brand-dot">.</span></Link><div className="nav-caption">YOUR LITTLE WORKSPACE</div><nav aria-label="Main navigation">{(Object.keys(paths) as View[]).map(name => <Link key={name} href={paths[name]} className={view === name ? 'active' : ''} aria-current={view === name ? 'page' : undefined}><Icon name={name} /><span>{name}</span><span className="nav-index" aria-hidden="true">{sectionNumbers[name]}</span><NavigationFeedback /></Link>)}</nav><div className="sidebar-note"><span className="note-spark" aria-hidden="true">✳</span><p>Little by little<br /><em>is still progress.</em></p><small>A little record of the work you do.</small></div><div className="sidebar-footer"><Icon name="lock" /><span>Just for you</span></div></aside><div className="wrap"><header className="row app-header"><span className="breadcrumb">Personal work log <span aria-hidden="true">/</span> <strong>{view}</strong></span><div className="header-actions"><span className="private-badge"><span /> Private workspace</span><button disabled={busy} onClick={() => mutate(async () => { const { error: signOutError } = await client.auth.signOut(); if (signOutError) throw signOutError; setRecords(emptyRecords()); setUser(null); }, 'Signed out.', false)}><Icon name="logout" />Sign out</button></div></header>
    <main key={routeKey} id="main-content" data-page-ready={loaded}><div className="page-heading"><div><p className="eyebrow"><span aria-hidden="true">{sectionNumbers[view]} / </span>{view === 'Home' ? 'YOUR WORK DASHBOARD' : 'YOUR ' + view.toUpperCase()}</p><h1 className="page-title">{view === 'Home' ? greeting : view}</h1><p className="page-intro">{introductions[view]}</p></div><div className="today-stamp"><span>{dateLabel(current, { month: 'short' })}</span><strong>{Number(current.slice(-2))}</strong><span>{dateLabel(current, { weekday: 'long' })}</span></div></div><div aria-live="polite">{notice && <p className="notice" role="status">{notice}</p>}</div>{error && <div className="error" role="alert"><p>{error}</p>{!loaded && <button disabled={busy} onClick={() => mutate(async () => {}, 'Saved data reloaded.')}>Reload saved data</button>}</div>}
    {!loaded ? <p role="status">{error ? 'Saved data is unavailable.' : 'Loading your saved work…'}</p> : <>
      {view === 'Home' && <><section className="hero"><div className="hero-copy"><span className="hero-label"><span aria-hidden="true">✳</span> A FRESH LITTLE START</span><h2>Small steps.<br /><em>A clearer picture.</em></h2><p>What I did at work, before I forget what I did at work.</p><Link className="button primary" href={`/worksheets?date=${current}`}>Log today’s work <Icon name="arrow" /></Link></div><GardenArt /><span className="hero-date">{dateLabel(current, { weekday: 'long', day: 'numeric', month: 'long' })}</span></section><PriorityReminder records={records} /><Countdowns view="Home" key={user.id} client={client} owner={user.id} current={current} selectedDate={date} mode={mode} /><div className="stats">{[[loggedSheets.filter(s => s.work_date >= monday(current) && s.work_date <= shift(monday(current), 6)).length, 'Days logged this week'], [loggedSheets.filter(s => s.work_date.startsWith(current.slice(0, 7))).length, 'Days logged this month'], [records.projects.length, 'Registered projects']].map(([count, label]) => <div className="card" key={label}><div className="count">{count}</div><span className="muted">{label}</span></div>)}</div><div className={`cols dashboard-grid ${detailsOpen ? 'has-details' : ''}`}><div className={`calendar-panel ${detailsOpen ? 'details-open' : ''}`}>{calendar()}{detailsOpen && dayPreview(date, true)}</div><section className="card project-breakdown"><p className="eyebrow">THE BIGGER PICTURE</p><h2>Work by project</h2><p className="muted">{allTime ? 'All time' : dateLabel(anchor, { month: 'long', year: 'numeric' })} · Share of logged updates</p><label className="check"><input type="checkbox" checked={allTime} onChange={e => setAllTime(e.target.checked)} /> All time</label>{shares.shares.map(share => <div className="share" key={share.id}><div className="row">{tag(share.id)}<span>{share.percent.toFixed(1)}%</span></div><div className="share-track"><div style={{ width: `${share.percent}%`, backgroundColor: displayColor(records.projects.find(p => p.id === share.id)?.color) }} /></div></div>)}<small>{shares.total ? `${shares.total} logged updates` : 'No work updates in this period.'}</small></section></div><section className="card recent-worksheets"><p className="eyebrow">PICK UP THE THREAD</p><h2>Recent worksheets</h2>{[...records.worksheets].sort((a, b) => b.work_date.localeCompare(a.work_date)).slice(0, 3).map(s => summary(s))}{!records.worksheets.length && <p className="muted">Your first worksheet starts with a work update.</p>}</section></>}
      {view === 'Calendar' && <>
        <Countdowns view="Calendar" key={user.id} client={client} owner={user.id} current={current} selectedDate={date} mode={mode} />
        <div className="row sub calendar-toolbar"><div className="row view-switcher" aria-label="Calendar view">{(['Month', 'Week', 'Day'] as Mode[]).map(value => <button key={value} aria-pressed={mode === value} className={mode === value ? 'active-mode' : ''} onClick={() => { setMode(value); setAnchor(date); setDetailsOpen(false); }}>{value}</button>)}</div><div className="row calendar-tools"><button aria-expanded={searchOpen} aria-controls="calendar-search" onClick={() => setSearchOpen(!searchOpen)}>Search logs</button><button onClick={() => { setDate(today()); setAnchor(today()); setDetailsOpen(false); }}>Today</button></div></div>
        {searchOpen && <section className="card search-card" id="calendar-search"><h2>Search logs</h2><div className="filters"><label>Keyword<input autoFocus type="search" value={query} placeholder="Find something you worked on" onChange={e => setQuery(e.target.value)} /></label><label>Project<select value={projectFilter} onChange={e => setProjectFilter(e.target.value)}><option value="">All projects</option>{records.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>From<input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label><label>To<input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></label></div>
          <div aria-live="polite">{from && to && from > to ? <p role="alert">Choose an end date on or after the start date.</p> : <><h3>{results.length} matching worksheets</h3>{results.map(s => summary(s, projectFilter))}{!results.length && <p className="muted">No matching logs. Try another keyword or date range.</p>}</>}{searchActive && <button onClick={() => { setQuery(''); setProjectFilter(''); setFrom(''); setTo(''); }}>Clear search</button>}</div>
        </section>}
        <div className="calendar-view-content" key={mode}>{mode === 'Day' ? <><div className="row sub"><button onClick={() => changePeriod(-1)}>Previous day</button><button onClick={() => changePeriod(1)}>Next day</button></div>{dayPreview(date)}</> : mode === 'Week' ?
          <div className="cols week-layout"><section className="card"><h2>Worksheets this week</h2><p className="muted">{dateLabel(monday(date))} – {dateLabel(shift(monday(date), 6))}</p>{records.worksheets.filter(s => s.work_date >= monday(date) && s.work_date <= shift(monday(date), 6)).sort((a, b) => a.work_date.localeCompare(b.work_date)).map(s => summary(s))}{!records.worksheets.some(s => s.work_date >= monday(date) && s.work_date <= shift(monday(date), 6)) && <p className="muted">Nothing logged this week.</p>}</section>{calendar(true, true)}</div> :
          <div className={`calendar-panel ${detailsOpen ? 'details-open' : ''}`}>{calendar()}{detailsOpen && dayPreview(date, true)}</div>}
        </div>
      </>}
      {view === 'Worksheets' && <>
        <div className="row sub date-toolbar"><label>Worksheet date<input type="date" value={date} required disabled={busy || !!editor} onChange={e => { if (e.target.value) { pick(e.target.value); setAnchor(e.target.value); } }} /></label><button disabled={busy || !!editor} onClick={() => { pick(today()); setAnchor(today()); }}>Today</button></div>
        <div className="cols worksheets"><div className="worksheet-card-stack" key={date}>{editor ? <DailyEditor date={date} create={editor.create} logs={records.work_logs.filter(l => l.worksheet_id === sheet?.id)} items={records.worksheet_items.filter(i => i.worksheet_id === sheet?.id)} projects={records.projects} busy={busy} save={saveDaily} cancel={() => { setDate(editor.returnDate); setAnchor(editor.returnDate); setEditor(null); setActiveSection('auto'); }} /> : <>
          <section className={`card worksheet-section daily-section ${expandedSection === 'daily' ? 'is-open' : ''}`}><button className="section-action primary" onClick={startNewLog}>+ New log</button><details open={expandedSection === 'daily'} onToggle={event => toggleSection('daily', event.currentTarget.open)}><summary><span className="stack-card-number" aria-hidden="true">01</span><span className="stack-card-title"><h2>Daily log</h2><span className="stack-card-caption">{records.work_logs.filter(l => l.worksheet_id === sheet?.id).length} work updates</span></span><span className="stack-card-chevron" aria-hidden="true" /></summary><div className="stack-card-body"><div className="row log-meta"><span>{dateLabel(date)} {records.work_logs.some(l => l.worksheet_id === sheet?.id) && <span className="pill">Saved log</span>}</span>{records.work_logs.some(l => l.worksheet_id === sheet?.id) && <button className="danger" disabled={busy} aria-pressed={selectingLogs} onClick={() => { cancelSelection(); setSelectingLogs(true); }}>Delete updates</button>}</div>{selectingLogs && <div className="bulk-delete-bar" role="group" aria-label="Delete selected work updates"><div className="row"><label className="bulk-select-all"><input type="checkbox" disabled={busy || confirmDelete} checked={dailyLogs.length > 0 && dailyLogs.every(row => selectedLogs.includes(row.id))} onChange={event => setSelectedLogs(event.target.checked ? dailyLogs.map(row => row.id) : [])} />Select all</label><span role="status">{selectedLogs.length} selected</span></div>{confirmDelete ? <><p>Delete {selectedLogs.length} selected work {selectedLogs.length === 1 ? 'update' : 'updates'}? This cannot be undone.</p><div className="row"><button disabled={busy} onClick={() => setConfirmDelete(false)}>Keep updates</button><button className="danger" disabled={busy} onClick={deleteSelectedLogs}>{busy ? 'Deleting…' : 'Confirm delete'}</button></div></> : <div className="row"><button disabled={busy} onClick={cancelSelection}>Cancel selection</button><button className="danger" disabled={busy || !selectedLogs.length} onClick={() => setConfirmDelete(true)}>Delete selected ({selectedLogs.length})</button></div>}</div>}{dailyLogs.map(entry => <EntryRow key={`${entry.id}:${selectingLogs}`} entry={entry} projects={records.projects} tag={tag(entry.project_id)} busy={busy || confirmDelete} save={saveEntry} remove={deleteEntry} selecting={selectingLogs} selected={selectedLogs.includes(entry.id)} onSelect={checked => setSelectedLogs(current => checked ? [...current, entry.id] : current.filter(id => id !== entry.id))} />)}{!records.work_logs.some(l => l.worksheet_id === sheet?.id) && <p className="muted">No work updates for this date.</p>}{!selectingLogs && <details className="add-update"><summary>Add an update to this day</summary><EntryForm projects={records.projects} busy={busy} save={saveEntry} /></details>}</div></details></section>
          {(['prioritise', 'next_step'] as const).map(kind => <ItemSection key={kind} kind={kind} open={expandedSection === kind} toggle={open => toggleSection(kind, open)} entries={records.worksheet_items.filter(e => e.worksheet_id === sheet?.id && e.kind === kind)} projects={records.projects} busy={busy} save={saveEntry} remove={deleteEntry} />)}
        </>}</div><div inert={!!editor} className={editor ? 'calendar-disabled' : ''}>{calendar(true)}</div></div>
      </>}
      {view === 'Notes' && <Notes key={user.id} client={client} owner={user.id} />}
      {view === 'Settings' && <><div id="countdowns"><Countdowns view="Settings" key={user.id} client={client} owner={user.id} current={current} selectedDate={date} mode={mode} /></div><form className="card preferences-card" onSubmit={event => { event.preventDefault(); try { localStorage.setItem(`worksheet-preferences:${user.id}`, JSON.stringify({ calendarView: defaultView, period })); setMode(defaultView); setAllTime(period === 'all'); setNotice('Preferences saved for this browser.'); } catch { setError('Preferences could not be saved in this browser.'); } }}><h2>Preferences</h2><div className="filters"><label>Default calendar view<select value={defaultView} onChange={e => setDefaultView(e.target.value as Mode)}>{(['Month', 'Week', 'Day'] as Mode[]).map(value => <option key={value}>{value}</option>)}</select></label><label>Work by project period<select value={period} onChange={e => setPeriod(e.target.value)}><option value="month">Dashboard calendar month</option><option value="all">All time</option></select></label></div><button className="primary">Save preferences</button></form><LogbookImporter key={user.id} projects={records.projects} existingDates={records.worksheets.map(sheet => sheet.work_date)} onImported={() => load(user.id)} /><section className="card registered-projects"><h2>Registered projects</h2><p className="muted">Keep project names and colours here. Updates can also be left unassigned.</p>{records.projects.map(project => <div key={project.id}><div className="row"><button className="project-name" onClick={() => setHistory(project.id)}>{tag(project.id)}</button><small>{new Set(records.work_logs.filter(l => l.project_id === project.id).map(l => l.worksheet_id)).size} days logged</small></div><ProjectEditor project={project} busy={busy} save={async (name, color) => mutate(async () => { const { error: writeError } = await client.from('projects').update({ name: name.trim(), color }).eq('id', project.id).eq('user_id', user.id).select('id').single(); if (writeError) throw writeError; }, 'Project updated.')} /></div>)}{!records.projects.length && <p>No projects yet. Add your first project below.</p>}</section><ProjectEditor busy={busy} save={async (name, color) => mutate(async () => { const { error: writeError } = await client.from('projects').insert({ name: name.trim(), color, user_id: user.id }); if (writeError) throw writeError; }, 'Project added.')} />{history && <section className="card"><h2>{records.projects.find(p => p.id === history)?.name} history</h2>{searchWorksheets(records, '', history, '', '').map(s => summary(s, history))}{!records.work_logs.some(l => l.project_id === history) && <p className="muted">No work updates for this project yet.</p>}</section>}<section className="card account-card"><h2>Your account</h2><p>{user.email}</p><form className="greeting-name-form" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); const displayName = String(form.get('greetingName') || '').trim(); if (!displayName) return; void mutate(async () => { const { data, error: nameError } = await client.auth.updateUser({ data: { display_name: displayName } }); if (nameError) throw nameError; setUser(data.user); }, 'Greeting name saved.', false); }}><label>Greeting name<input name="greetingName" defaultValue={name} maxLength={60} required autoComplete="given-name" placeholder="For example, Aqilah" /></label><button disabled={busy}>Save name</button></form><p className="muted">Calendar defaults use Asia/Kuala_Lumpur. Only your account can access your records.</p></section></>}
    </>}</main><footer><span><Icon name="leaf" /> A little more remembered.</span><span>Worksheet · Asia/Kuala_Lumpur</span></footer></div></div>;
}

type Save = (content: string, project: string, kind?: Entry['kind'], id?: string, completedLines?: number[]) => Promise<boolean>;
function EntryForm({ projects, kind, entry, busy, save, cancel }: { projects: Project[]; kind?: Entry['kind']; entry?: Entry; busy: boolean; save: Save; cancel?: () => void }) {
  const inputId = useId();
  const [content, setContent] = useState(checklistContent(entry?.content || '').content);
  const [project, setProject] = useState(entry?.project_id || '');
  const label = kind === 'prioritise' ? 'Prioritise item' : kind === 'next_step' ? 'Next Step item' : 'Work update';
  return <form className="entry-form stack" onSubmit={async event => { event.preventDefault(); if (contentText(content).trim() && contentFits(content, kind ? 1000 : 4000) && await save(content, project, kind, entry?.id)) { setContent(''); cancel?.(); } }}><fieldset disabled={busy} className="stack"><legend>{entry ? `Edit ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`}</legend>{!kind && <label>Project <span className="optional">(optional)</span><select value={project} onChange={e => setProject(e.target.value)}><option value="">Unassigned</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}<div className="entry-input"><label htmlFor={inputId}>{label}</label><RichTextEditor id={inputId} label={label} value={content} limit={kind ? 1000 : 4000} disabled={busy} onChange={setContent} placeholder={kind ? 'What should you pick up next?' : 'What did you do?'} /></div><div className="row actions">{cancel && <button type="button" onClick={cancel}>Cancel</button>}<button className="primary" disabled={!contentText(content).trim() || !contentFits(content, kind ? 1000 : 4000)}>{busy ? 'Saving…' : entry ? 'Save changes' : kind ? 'Add item' : 'Save update'}</button></div></fieldset></form>;
}

function EntryRow({ entry, projects, tag, busy, save, remove, selecting = false, selected = false, onSelect, managing = true }: { entry: Entry; managing?: boolean; projects: Project[]; tag?: React.ReactNode; busy: boolean; save: Save; remove: (entry: Entry) => Promise<boolean>; selecting?: boolean; selected?: boolean; onSelect?: (checked: boolean) => void }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pendingCompletion, setPendingCompletion] = useState<number[] | null>(null);
  const [completionError, setCompletionError] = useState(false);
  return <div className={`line ${entry.kind === 'prioritise' ? 'checklist-entry' : ''} ${selecting ? 'selectable-update' : ''} ${selected ? 'selected-update' : ''}`}>
    {selecting && <label className="update-selection"><input type="checkbox" disabled={busy} checked={selected} onChange={event => onSelect?.(event.target.checked)} aria-label={`Select work update: ${contentText(entry.content).slice(0, 100)}`} />Select update</label>}
    {editing ? <EntryForm projects={projects} kind={entry.kind} entry={entry} busy={busy} save={save} cancel={() => setEditing(false)} /> : <>{tag}<RichContent className="text" value={entry.content} completedLines={pendingCompletion ?? completedChecklistLines(entry)} disabled={busy || pendingCompletion !== null} onToggle={entry.kind === 'prioritise' ? async index => {
      const completed = completedChecklistLines(entry);
      const next = completed.includes(index) ? completed.filter(line => line !== index) : [...completed, index];
      setCompletionError(false); setPendingCompletion(next);
      try { if (!await save(entry.content, '', entry.kind, entry.id, next)) setCompletionError(true); }
      finally { setPendingCompletion(null); }
    } : undefined} />{completionError && <p role="alert" className="error">Could not save the crossed-out item. Please try again; details are shown above.</p>}<div className="row actions" hidden={selecting || !managing}>{deleting ? <><span>Delete this item?</span><button disabled={busy} onClick={() => setDeleting(false)}>Keep item</button><button className="danger" disabled={busy} onClick={() => remove(entry)}>Delete item</button></> : <><button disabled={busy} onClick={() => setEditing(true)}>Edit</button><button disabled={busy} onClick={() => setDeleting(true)}>Delete</button></>}</div></>}</div>;
}

function ItemSection({ kind, entries, projects, busy, save, remove, open, toggle }: { kind: 'prioritise' | 'next_step'; entries: Entry[]; projects: Project[]; busy: boolean; save: Save; remove: (entry: Entry) => Promise<boolean>; open: boolean; toggle: (open: boolean) => void }) {
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);
  const title = kind === 'prioritise' ? 'Prioritise' : 'Next Step';
  const progress = prioritiseProgress(entries);
  return <section className={`card worksheet-section ${kind}-section ${open ? 'is-open' : ''}`}><button className="section-action" aria-label={`Add new ${title.toLowerCase()}`} onClick={() => { toggle(true); setAdding(true); }}>+ Add new</button><details open={open} onToggle={event => toggle(event.currentTarget.open)}><summary><span className="stack-card-number" aria-hidden="true">{kind === 'prioritise' ? '02' : '03'}</span><span className="stack-card-title"><h2>{title}</h2><span className="stack-card-caption">{kind === 'prioritise' ? `${progress.completed} / ${progress.total} completed · ${progress.pending} pending` : 'Notes'}</span>{kind === 'prioritise' && <progress className="priority-progress" aria-label="Prioritise completion" value={progress.completed} max={progress.total || 1} />}</span><span className="stack-card-chevron" aria-hidden="true" /></summary><div className="stack-card-body">{entries.map(entry => <EntryRow key={entry.id} entry={entry} projects={projects} busy={busy} save={save} remove={remove} managing={kind === 'next_step' || managing} />)}{kind === 'prioritise' && !!entries.length && <div className="row actions checklist-manage"><button type="button" disabled={busy} aria-pressed={managing} onClick={() => setManaging(!managing)}>{managing ? 'Done editing' : 'Manage items'}</button></div>}{!entries.length && <p className="muted">Nothing added yet.</p>}{adding && <EntryForm kind={kind} projects={projects} busy={busy} save={save} cancel={() => setAdding(false)} />}</div></details></section>;
}

function ProjectEditor({ project, busy, save }: { project?: Project; busy: boolean; save: (name: string, color: string) => Promise<boolean> }) {
  const [name, setName] = useState(project?.name || '');
  const [color, setColor] = useState(project?.color || palette[0]);
  return <form className={project ? 'line' : 'card'} onSubmit={async event => { event.preventDefault(); if (await save(name, color) && !project) { setName(''); } }}>
    {!project && <h2>Register a project</h2>}<fieldset className="filters" disabled={busy}><legend className="sr-only">{project ? `Edit ${project.name}` : 'New project'}</legend><label>Project name<input value={name} maxLength={80} required onChange={e => setName(e.target.value)} /></label><label>Colour<input type="color" value={color} onChange={e => setColor(e.target.value)} list="project-colours" /></label><button className={project ? '' : 'primary'} disabled={!name.trim()}>{project ? 'Save project' : 'Add project'}</button></fieldset>{!project && <datalist id="project-colours">{palette.map(p => <option value={p} key={p} />)}</datalist>}
  </form>;
}
