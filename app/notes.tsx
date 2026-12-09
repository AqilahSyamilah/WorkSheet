'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import RichTextEditor from './rich-text-editor';
import { contentText } from '@/lib/model';
import { newNote, noteSearch, removeFlowNode, flowConnection, type NotePage } from '@/lib/notes';

export default function Notes({ client, owner }: { client: SupabaseClient; owner: string }) {
  const [pages, setPages] = useState<NotePage[]>([]);
  const [active, setActive] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [tick, setTick] = useState(0);
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(false);
  const [selection, setSelection] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [edgeLabel, setEdgeLabel] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const saved = useRef(new Map<string, string>());
  const inFlight = useRef(false);
  const cacheKey = `worksheet-note-drafts:${owner}`;
  const page = pages.find(item => item.id === active);
  const matchingPages = pages.filter(item => noteSearch({ ...item, content: contentText(item.content) }, query));
  const dirty = pages.filter(item => saved.current.get(item.id) !== JSON.stringify(item));

  useEffect(() => {
    let alive = true;
    async function load() {
      const rows: NotePage[] = [];
      for (let offset = 0; ; offset += 500) {
        const { data, error: failure } = await client.from('notes').select('*').eq('user_id', owner).order('updated_at', { ascending: false }).order('id').range(offset, offset + 499);
        if (failure) throw failure;
        rows.push(...data as NotePage[]);
        if (data.length < 500) break;
      }
      if (!alive) return;
      saved.current = new Map(rows.map(item => [item.id, JSON.stringify(item)]));
      try {
        const drafts = JSON.parse(localStorage.getItem(cacheKey) || '[]') as NotePage[];
        for (const draft of drafts) {
          if (draft.user_id !== owner || !Array.isArray(draft.nodes) || !Array.isArray(draft.stickies) || !Array.isArray(draft.edges)) continue;
          const index = rows.findIndex(item => item.id === draft.id);
          if (index < 0) rows.unshift(draft); else rows[index] = draft;
        }
      } catch { setStorageError(true); }
      setPages(rows); setActive(rows[0]?.id || ''); setLoaded(true);
    }
    load().catch(() => { if (alive) setError('Notes could not load. Check your connection and that the Notes migration has been applied.'); });
    return () => { alive = false; };
  }, [client, owner, cacheKey]);

  useEffect(() => {
    if (!loaded) return;
    const drafts = pages.filter(item => saved.current.get(item.id) !== JSON.stringify(item));
    try { localStorage.setItem(cacheKey, JSON.stringify(drafts)); setStorageError(false); } catch { setStorageError(true); }
    if (!drafts.length || error || inFlight.current) return;
    const timer = window.setTimeout(async () => {
      inFlight.current = true; setSaving(true);
      let failed = false;
      try {
        for (const draft of drafts) {
          if (draft.content.length > 100000) throw new Error('This page is too long. Shorten the writing to save it.');
          const { error: failure } = await client.from('notes').upsert({ ...draft, title: draft.title.trim() || 'Untitled note' }).select('id').single();
          if (failure) throw failure;
          saved.current.set(draft.id, JSON.stringify(draft));
        }
      } catch (failure) { failed = true; setError(failure && typeof failure === 'object' && 'message' in failure ? String(failure.message) : 'Changes could not save. Your draft is still here. Retry when connected.'); }
      finally { inFlight.current = false; setSaving(false); if (!failed) setTick(value => value + 1); }
    }, 700);
    return () => window.clearTimeout(timer);
  }, [pages, loaded, error, tick, client, cacheKey]);

  useEffect(() => {
    if (!dirty.length) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty.length]);

  function update(changes: Partial<NotePage>) {
    setPages(items => items.map(item => item.id === active ? { ...item, ...changes, updated_at: new Date().toISOString() } : item));
  }
  function choose(id: string) { setActive(id); setSelection(''); setFrom(''); setTo(''); setConfirmDelete(false); }
  function create() { const note = newNote(owner); setPages(items => [note, ...items]); setQuery(''); choose(note.id); }
  async function deletePage() {
    if (!page || inFlight.current || dirty.length) return;
    setDeleting(true);
    const { error: failure } = await client.from('notes').delete().eq('id', page.id).eq('user_id', owner).select('id').single();
    setDeleting(false);
    if (failure) { setError('The page could not be deleted. Please retry.'); return; }
    saved.current.delete(page.id);
    setPages(items => items.filter(item => item.id !== page.id));
    choose(pages.find(item => item.id !== page.id)?.id || '');
  }
  const selected = page?.nodes.find(node => node.id === selection);
  function moveNode(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (!page) return;
    const node = page.nodes.find(item => item.id === id)!;
    const start = { x: event.clientX, y: event.clientY, nx: node.x, ny: node.y };
    event.currentTarget.setPointerCapture(event.pointerId);
    const element = event.currentTarget;
    const move = (next: globalThis.PointerEvent) => {
      const x = Math.max(12, Math.min(800, start.nx + next.clientX - start.x));
      const y = Math.max(12, Math.min(470, start.ny + next.clientY - start.y));
      setPages(items => items.map(item => item.id === active ? { ...item, updated_at: new Date().toISOString(), nodes: item.nodes.map(n => n.id === id ? { ...n, x, y } : n) } : item));
    };
    const end = () => { element.removeEventListener('pointermove', move); element.removeEventListener('pointerup', end); element.removeEventListener('pointercancel', end); };
    element.addEventListener('pointermove', move); element.addEventListener('pointerup', end); element.addEventListener('pointercancel', end);
  }

  return <section className={`notes-space ${focus ? 'notes-focused' : ''}`} aria-label="Notebook">
    {error && <div className="error" role="alert"><p>{error}</p><button onClick={() => { if (!loaded) window.location.reload(); else { setError(''); setTick(value => value + 1); } }}>Retry notes</button></div>}
    {!loaded ? <p role="status">{error ? 'Your existing notes have not been changed.' : 'Opening your notebook…'}</p> : <>
      <aside className="notes-library" aria-label="Note pages">
        <div className="row"><div><p className="eyebrow">ROOM FOR YOUR IDEAS</p><h2>My notebook</h2></div><span className="notes-count">{pages.length}</span></div>
        <button className="primary" onClick={create}>＋ New page</button>
        <input aria-label="Search notes" placeholder="Find a thought…" type="search" value={query} onChange={event => setQuery(event.target.value)} />
        <div className="notes-page-list">{matchingPages.map(item => <button key={item.id} className={active === item.id ? 'selected' : ''} aria-pressed={active === item.id} onClick={() => choose(item.id)}><span className="note-page-symbol" aria-hidden="true">▤</span><span><strong>{item.title || 'Untitled note'}</strong><small>{item.next_step || `${item.stickies.length} sticky notes · ${item.nodes.length} flow steps`}</small></span></button>)}{query && !matchingPages.length && <p className="muted">No matching thoughts. Try another word.</p>}</div>
        <p className="notes-gentle">A place for the unfinished.<br />You can organise it later.</p>
      </aside>
      <div className="notes-workspace">
        <div className="notes-topbar"><span role="status" className="notes-save">{error ? 'Changes need attention' : saving ? 'Saving…' : dirty.length ? 'Unsaved changes…' : '✓ All changes saved'}</span><button aria-pressed={focus} onClick={() => setFocus(value => !value)}>{focus ? '↗ Exit focus' : '↙ Focus mode'}</button></div>
        {page ? <article className="note-paper" aria-label="Current note">
          <div className="note-paper-heading"><p className="eyebrow">THINK ON PAPER</p><input aria-label="Page title" className="note-title-input" maxLength={120} value={page.title} onChange={event => update({ title: event.target.value })} placeholder="Give this thought a name" /></div>
          <label className="note-next"><span>↳ My next small step</span><input maxLength={240} value={page.next_step} onChange={event => update({ next_step: event.target.value })} placeholder="One small thing I can do next…" /></label>
          <div className="note-writing-grid"><section className="note-writing" aria-label="Writing"><div className="notes-section-heading"><h3>Get it out of your head</h3><small>No perfect words needed.</small></div><RichTextEditor key={page.id} id="note-body" label="Note content" value={page.content} onChange={content => update({ content })} limit={100000} placeholder="Start anywhere. An idea, a question, a messy first thought…" /></section>
            <aside className="sticky-rail" aria-label="Sticky notes"><div className="notes-section-heading"><h3>Keep in sight</h3><small>Little reminders & loose ideas</small></div>{page.stickies.map((card, index) => <div className={`note-sticky sticky-${card.color}`} key={card.id}><textarea aria-label={`Sticky note ${index + 1}`} maxLength={1000} value={card.text} placeholder="Don’t let this one slip away…" onChange={event => update({ stickies: page.stickies.map(item => item.id === card.id ? { ...item, text: event.target.value } : item) })} /><div className="row"><select aria-label={`Sticky note ${index + 1} colour`} value={card.color} onChange={event => update({ stickies: page.stickies.map(item => item.id === card.id ? { ...item, color: event.target.value as typeof card.color } : item) })}><option value="butter">Butter</option><option value="sage">Sage</option><option value="rose">Rose</option></select><button aria-label={`Remove sticky note ${index + 1}`} onClick={() => update({ stickies: page.stickies.filter(item => item.id !== card.id) })}>×</button></div></div>)}<button className="add-sticky" disabled={page.stickies.length >= 30} onClick={() => update({ stickies: [...page.stickies, { id: crypto.randomUUID(), text: '', color: 'butter' }] })}>＋ Sticky note</button></aside>
          </div>
          <section className="note-flow" aria-label="Flowchart"><div className="notes-section-heading row"><div><p className="eyebrow">CONNECT THE DOTS</p><h3>See how it fits together</h3><small>Drag steps to arrange. Select one to edit or move with arrow keys.</small></div><div className="note-flow-actions">{(['step', 'decision'] as const).map(kind => <button key={kind} disabled={page.nodes.length >= 60} onClick={() => { const id = crypto.randomUUID(); update({ nodes: [...page.nodes, { id, text: kind === 'step' ? 'New step' : 'A decision?', kind, x: 30 + page.nodes.length % 4 * 210, y: 40 + Math.floor(page.nodes.length / 4) % 4 * 120 }] }); setSelection(id); }}>＋ {kind === 'step' ? 'Step' : 'Decision'}</button>)}</div></div>
            <div className="flow-scroll"><div className="flow-canvas"><svg className="flow-lines" width="1000" height="600" aria-label="Flow connections"><defs><marker id="note-arrow" markerWidth="9" markerHeight="9" refX="8" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8" fill="none" stroke="#61765b" strokeWidth="1.5" /></marker></defs>{page.edges.map(edge => { const a = page.nodes.find(n => n.id === edge.from), b = page.nodes.find(n => n.id === edge.to); if (!a || !b) return null; const connection = flowConnection(a, b); return <g key={edge.id}><path d={connection.path} fill="none" stroke="#61765b" strokeWidth="2" markerEnd="url(#note-arrow)" /><text x={connection.x} y={connection.y} fill="#394f36" fontSize="13">{edge.label}</text></g>; })}</svg>
              {!page.nodes.length && <div className="flow-empty"><span aria-hidden="true">▢ → ◇ → ▢</span><p>A little structure for a big idea.</p><small>Add a step to start your flowchart.</small></div>}
              {page.nodes.map(node => <button key={node.id} className={`flow-node ${node.kind} ${selection === node.id ? 'selected' : ''}`} style={{ left: node.x, top: node.y }} aria-label={`Flow step: ${node.text}`} aria-pressed={selection === node.id} onClick={() => setSelection(node.id)} onPointerDown={event => { setSelection(node.id); moveNode(event, node.id); }} onKeyDown={event => { const deltas: Record<string, number[]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }; const d = deltas[event.key]; if (d) { event.preventDefault(); update({ nodes: page.nodes.map(n => n.id === node.id ? { ...n, x: Math.max(12, Math.min(800, n.x + d[0])), y: Math.max(12, Math.min(470, n.y + d[1])) } : n) }); } }}>{node.kind === 'decision' && <span aria-hidden="true">◇</span>}{node.text}</button>)}
            </div></div>
            {selected && <div className="flow-inspector"><label>Step text<input aria-label="Flow step text" maxLength={120} value={selected.text} onChange={event => update({ nodes: page.nodes.map(n => n.id === selection ? { ...n, text: event.target.value } : n) })} /></label><button onClick={() => { update(removeFlowNode(page, selection)); setSelection(''); setFrom(''); setTo(''); }}>Remove step</button><button onClick={() => setSelection('')}>Done</button></div>}
            {page.nodes.length > 1 && <form className="flow-connect" onSubmit={event => { event.preventDefault(); if (!from || !to || from === to || page.edges.some(e => e.from === from && e.to === to)) return; update({ edges: [...page.edges, { id: crypto.randomUUID(), from, to, label: edgeLabel }] }); setEdgeLabel(''); }}><label>From<select aria-label="From" required value={from} onChange={event => setFrom(event.target.value)}><option value="">Choose a step</option>{page.nodes.map(n => <option key={n.id} value={n.id}>{n.text}</option>)}</select></label><span aria-hidden="true">→</span><label>To<select aria-label="To" required value={to} onChange={event => setTo(event.target.value)}><option value="">Choose a step</option>{page.nodes.filter(n => n.id !== from).map(n => <option key={n.id} value={n.id}>{n.text}</option>)}</select></label><label>Label (optional)<input value={edgeLabel} maxLength={60} placeholder="e.g. Yes" onChange={event => setEdgeLabel(event.target.value)} /></label><button disabled={!from || !to || from === to || page.edges.length >= 120 || page.edges.some(e => e.from === from && e.to === to)}>Connect</button></form>}
            {!!page.edges.length && <ul className="flow-edge-list">{page.edges.map(edge => <li key={edge.id}><span>{page.nodes.find(n => n.id === edge.from)?.text} → {page.nodes.find(n => n.id === edge.to)?.text}{edge.label && ` · ${edge.label}`}</span><button aria-label={`Remove connection ${page.edges.indexOf(edge) + 1}`} onClick={() => update({ edges: page.edges.filter(e => e.id !== edge.id) })}>×</button></li>)}</ul>}
          </section>
          <footer className="note-footer"><small>Make room for a thought. Come back when you’re ready.</small>{confirmDelete ? <div className="row"><span>Delete this page permanently?</span><button disabled={saving || !!dirty.length || deleting} onClick={deletePage}>Delete page</button><button onClick={() => setConfirmDelete(false)}>Keep page</button></div> : <button onClick={() => setConfirmDelete(true)}>Delete page</button>}</footer>
        </article> : <div className="notes-empty"><span aria-hidden="true">✳</span><h2>A little space to think.</h2><p>Write it down, keep a reminder, or map out an idea.<br />Start with one thought. The rest can wait.</p><button className="primary" onClick={create}>＋ Create your first page</button></div>}
      </div>
    </>}
    {storageError && <p role="alert">Browser draft recovery is unavailable. Keep this tab open until all changes are saved.</p>}
  </section>;
}
