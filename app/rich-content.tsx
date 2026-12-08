import { Fragment, type ReactNode } from 'react';
import { checklistLines, richDocument, type RichNode } from '@/lib/model';

function renderNode(node: RichNode, index: number): ReactNode {
  if (node.type === 'text') {
    let text: ReactNode = node.text || '';
    for (const mark of node.marks || []) {
      switch (mark.type) {
        case 'bold': text = <strong>{text}</strong>; break;
        case 'italic': text = <em>{text}</em>; break;
        case 'underline': text = <u>{text}</u>; break;
        case 'strike': text = <s>{text}</s>; break;
        case 'code': text = <code>{text}</code>; break;
        case 'textStyle': {
          const color = typeof mark.attrs?.color === 'string' && /^#[\da-f]{6}$/i.test(mark.attrs.color) ? mark.attrs.color : undefined;
          const fontSize = typeof mark.attrs?.fontSize === 'string' && /^(12|14|16|18|20|22|24|26|28|32)px$/.test(mark.attrs.fontSize) ? mark.attrs.fontSize : undefined;
          text = <span style={{ color, fontSize }}>{text}</span>; break;
        }
      }
    }
    return <Fragment key={index}>{text}</Fragment>;
  }
  const children = (node.content || []).map(renderNode);
  switch (node.type) {
    case 'paragraph': return <p key={index}>{children.length ? children : <br />}</p>;
    case 'bulletList': return <ul key={index}>{children}</ul>;
    case 'orderedList': return <ol key={index} start={typeof node.attrs?.start === 'number' && node.attrs.start > 0 && node.attrs.start < 10000 ? node.attrs.start : 1}>{children}</ol>;
    case 'listItem': return <li key={index}>{children}</li>;
    case 'hardBreak': return <br key={index} />;
    case 'blockquote': return <blockquote key={index}>{children}</blockquote>;
    case 'heading': return node.attrs?.level === 3 ? <h3 key={index}>{children}</h3> : <h2 key={index}>{children}</h2>;
    case 'codeBlock': return <pre key={index}><code>{children}</code></pre>;
    case 'horizontalRule': return <hr key={index} />;
    // Unknown nodes have no executable behavior or arbitrary HTML attributes.
    default: return <Fragment key={index}>{children}</Fragment>;
  }
}

export default function RichContent({ value, className = '', completedLines, onToggle, disabled = false }: { value: string; className?: string; completedLines?: number[]; onToggle?: (index: number) => void; disabled?: boolean }) {
  if (onToggle) return <div className={`rich-content checklist ${className}`}>
    {checklistLines(value).map((line, index) => <button type="button" className={`checklist-line ${completedLines?.includes(index) ? 'is-complete' : ''}`} key={index}
      aria-pressed={completedLines?.includes(index) ?? false} disabled={disabled} onClick={() => onToggle(index)} title="Click to cross out or restore this item">
      <span className="checklist-text">{line.content?.map(renderNode)}</span>
    </button>)}
  </div>;
  return <div className={`rich-content ${className}`}>{richDocument(value).content?.map(renderNode)}</div>;
}
