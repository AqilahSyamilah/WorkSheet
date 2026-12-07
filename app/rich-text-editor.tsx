'use client';

import { useEffect, useRef } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Color, FontSize, TextStyle } from '@tiptap/extension-text-style';
import Placeholder from '@tiptap/extension-placeholder';
import { contentFits, contentText, richDocument, serializeRichText, type RichNode } from '@/lib/model';

const colours = [['Ink', '#29372c'], ['Terracotta', '#a64b35'], ['Forest', '#466445'], ['Gold', '#936817'], ['Plum', '#79546f'], ['Rose', '#a34f65']];

export default function RichTextEditor({ id, label, value, onChange, limit = 4000, disabled = false, autoFocus = false, placeholder = 'What did you do?' }: {
  id: string; label: string; value: string; onChange: (value: string) => void; limit?: number; disabled?: boolean; autoFocus?: boolean; placeholder?: string;
}) {
  const lastValue = useRef(value);
  const editor = useEditor({
    immediatelyRender: false,
    shouldRerenderOnTransaction: true,
    extensions: [StarterKit.configure({ link: false, heading: { levels: [2, 3] } }), TextStyle, Color, FontSize, Placeholder.configure({ placeholder })],
    content: richDocument(value),
    autofocus: autoFocus ? 'end' : false,
    editable: !disabled,
    editorProps: { attributes: { id, role: 'textbox', 'aria-label': label, 'aria-multiline': 'true', 'aria-describedby': `${id}-help`, spellcheck: 'true' } },
    onUpdate: ({ editor: current }) => {
      const next = serializeRichText(current.getJSON() as RichNode);
      lastValue.current = next;
      onChange(next);
    },
  });
  useEffect(() => { if (editor && value !== lastValue.current) { editor.commands.setContent(richDocument(value), { emitUpdate: false }); lastValue.current = value; } }, [value, editor]);
  useEffect(() => { editor?.setEditable(!disabled); }, [disabled, editor]);

  const tooLong = !contentFits(value, limit);
  const tool = (name: string, icon: React.ReactNode, action: () => void, active = false, unavailable = false) => <button type="button" aria-label={name} title={name} aria-pressed={active} disabled={!editor || disabled || unavailable} onMouseDown={event => event.preventDefault()} onClick={action}>{icon}</button>;
  return <div className={`rich-editor ${tooLong ? 'too-long' : ''}`}>
    <div className="format-toolbar" role="toolbar" aria-label={`${label} formatting`}>
      <div className="format-group">
        {tool('Bold', <strong>B</strong>, () => { editor?.chain().focus().toggleBold().run(); }, editor?.isActive('bold'))}
        {tool('Italic', <em>I</em>, () => { editor?.chain().focus().toggleItalic().run(); }, editor?.isActive('italic'))}
        {tool('Underline', <u>U</u>, () => { editor?.chain().focus().toggleUnderline().run(); }, editor?.isActive('underline'))}
        {tool('Strikethrough', <s>S</s>, () => { editor?.chain().focus().toggleStrike().run(); }, editor?.isActive('strike'))}
      </div>
      <div className="format-group">
        {tool('Bullet list', <ListIcon />, () => { editor?.chain().focus().toggleBulletList().run(); }, editor?.isActive('bulletList'))}
        {tool('Numbered list', <ListIcon numbered />, () => { editor?.chain().focus().toggleOrderedList().run(); }, editor?.isActive('orderedList'))}
        <select aria-label="Text size" title="Text size" disabled={!editor || disabled} value={editor?.getAttributes('textStyle').fontSize || '16px'} onChange={event => { editor?.chain().focus().setFontSize(event.target.value).run(); }}><option value="14px">Small</option><option value="16px">Normal</option><option value="20px">Large</option><option value="24px">Larger</option></select>
      </div>
      <div className="format-group">
        <details className="colour-menu"><summary aria-label="Text colour" title="Text colour"><span style={{ borderBottomColor: editor?.getAttributes('textStyle').color || '#29372c' }}>A</span><span aria-hidden="true">⌄</span></summary><div className="colour-options"><span>Text colour</span><div>{colours.map(([name, color]) => <button type="button" key={color} aria-label={`Text colour: ${name}`} title={name} disabled={!editor || disabled} style={{ backgroundColor: color }} onMouseDown={event => event.preventDefault()} onClick={event => { editor?.chain().focus().setColor(color).run(); event.currentTarget.closest('details')?.removeAttribute('open'); }} />)}</div><label>Custom colour<input type="color" aria-label="Custom text colour" disabled={!editor || disabled} value={/^#[\da-f]{6}$/i.test(editor?.getAttributes('textStyle').color || '') ? editor?.getAttributes('textStyle').color : '#29372c'} onChange={event => { editor?.chain().focus().setColor(event.target.value).run(); }} /></label></div></details>
        {tool('Clear formatting', <span aria-hidden="true">T̸</span>, () => { editor?.chain().focus().unsetAllMarks().clearNodes().run(); })}
      </div>
      <div className="format-group history-tools">
        {tool('Undo', <span aria-hidden="true">↶</span>, () => { editor?.chain().focus().undo().run(); }, false, !editor?.can().undo())}
        {tool('Redo', <span aria-hidden="true">↷</span>, () => { editor?.chain().focus().redo().run(); }, false, !editor?.can().redo())}
      </div>
    </div>
    <EditorContent editor={editor} />
    <div className="editor-help" id={`${id}-help`}><span>{tooLong ? 'Too long. Shorten this text or add another item.' : 'Select text to format · Ctrl+B / Ctrl+I / Ctrl+U'}</span><span>{contentText(value).length} characters</span></div>
    {tooLong && <p className="editor-limit" role="alert">Shorten this text before saving.</p>}
  </div>;
}

function ListIcon({ numbered = false }: { numbered?: boolean }) {
  return <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 5h10M8 10h10M8 15h10" />{numbered ? <path d="M2 2h1v5M2 7h2M2 10h2v2l-2 4h2" /> : <><circle cx="3" cy="5" r=".8" fill="currentColor" /><circle cx="3" cy="10" r=".8" fill="currentColor" /><circle cx="3" cy="15" r=".8" fill="currentColor" /></>}</svg>;
}
