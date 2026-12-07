'use client';
import { useId, useRef, useState } from 'react';
import type { Entry, Project } from '@/lib/model';
import { contentFits, contentText } from '@/lib/model';
import RichTextEditor from './rich-text-editor';

export type DailyDraft = { date: string; updates: { project_id: string; content: string }[]; prioritise: string[]; nextSteps: string[]; create: boolean };
export default function DailyEditor({ date, create, logs, items, projects, busy, save, cancel }: {
  date: string; create: boolean; logs: Entry[]; items: Entry[]; projects: Project[]; busy: boolean;
  save: (draft: DailyDraft) => Promise<boolean>; cancel: () => void;
}) {
  const uid = useId();
  const next = useRef(logs.length + 1);
  const [day, setDay] = useState(date);
  const [rows, setRows] = useState(logs.length ? logs.map((log, index) => ({ key: index, content: log.content, project_id: log.project_id || '' })) : [{ key: 0, content: '', project_id: '' }]);
  const [prioritise, setPrioritise] = useState(items.filter(i => i.kind === 'prioritise').map(i => i.content));
  const [nextSteps, setNextSteps] = useState(items.filter(i => i.kind === 'next_step').map(i => i.content));
  const hasText = (value: string) => !!contentText(value).trim();
  const valid = rows.some(r => hasText(r.content)) && rows.every(r => contentFits(r.content, 4000)) && [...prioritise, ...nextSteps].every(value => contentFits(value, 1000));
  return <form onSubmit={async event => { event.preventDefault(); if (!valid) return; await save({ date: day, updates: rows.filter(r => hasText(r.content)).map(r => ({ project_id: r.project_id, content: r.content.trim() })), prioritise: prioritise.filter(hasText), nextSteps: nextSteps.filter(hasText), create }); }}>
    <section className="card stack"><h2 tabIndex={-1} autoFocus>{create ? 'New daily log' : 'Edit daily log'}</h2>
      <label>Log date<input type="date" value={day} required readOnly={!create} onChange={e => setDay(e.target.value)} /></label>
      <fieldset disabled={busy} className="daily-fields stack"><legend className="sr-only">Daily updates</legend>
        {rows.map((row, index) => <fieldset className="stack" key={row.key}><legend>Work update {index + 1}</legend>
          <label>Project <span className="optional">(optional)</span><select value={row.project_id} onChange={e => setRows(rows.map(r => r.key === row.key ? { ...r, project_id: e.target.value } : r))}><option value="">Unassigned</option>{projects.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
          <label htmlFor={`${uid}-${row.key}`}>Work update</label><RichTextEditor id={`${uid}-${row.key}`} label="Work update" disabled={busy} autoFocus={index === 0} value={row.content} onChange={content => setRows(current => current.map(r => r.key === row.key ? { ...r, content } : r))} />
          <button type="button" onClick={() => setRows(rows.filter(r => r.key !== row.key))}>Remove update</button>
        </fieldset>)}
        <button type="button" onClick={() => setRows([...rows, { key: next.current++, content: '', project_id: '' }])}>+ Add project update</button>
        <SupplementEditors title="Prioritise" id={`${uid}-prioritise`} values={prioritise} change={setPrioritise} busy={busy} />
        <SupplementEditors title="Next Step" id={`${uid}-next`} values={nextSteps} change={setNextSteps} busy={busy} />
        <div className="row actions"><button type="button" onClick={cancel}>Cancel</button><button className="primary" disabled={!valid}>{busy ? 'Saving…' : 'Save log'}</button></div>
      </fieldset>
    </section>
  </form>;
}

function SupplementEditors({ title, id, values, change, busy }: { title: string; id: string; values: string[]; change: (values: string[]) => void; busy: boolean }) {
  return <details open={values.length ? true : undefined}><summary>{title} (optional)</summary><div className="supplement-editors stack">{values.map((value, index) => <div key={index}><label htmlFor={`${id}-${index}`}>{title} item {index + 1}</label><RichTextEditor id={`${id}-${index}`} label={`${title} item ${index + 1}`} value={value} limit={1000} disabled={busy} onChange={content => change(values.map((v, i) => i === index ? content : v))} placeholder="What should you pick up next?" /><button type="button" onClick={() => change(values.filter((_, i) => i !== index))}>Remove item</button></div>)}<button type="button" onClick={() => change([...values, ''])}>+ Add {title.toLowerCase()} item</button></div></details>;
}
