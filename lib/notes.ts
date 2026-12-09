export type NoteCard = { id: string; text: string; color: 'butter' | 'sage' | 'rose' };
export type FlowNode = { id: string; text: string; x: number; y: number; kind: 'step' | 'decision' };
export type FlowEdge = { id: string; from: string; to: string; label: string };
export type NotePage = { id: string; user_id: string; title: string; content: string; next_step: string; stickies: NoteCard[]; nodes: FlowNode[]; edges: FlowEdge[]; updated_at: string };
export function newNote(owner: string): NotePage {
  return { id: crypto.randomUUID(), user_id: owner, title: 'Untitled note', content: '', next_step: '', stickies: [], nodes: [], edges: [], updated_at: new Date().toISOString() };
}
export function noteSearch(page: NotePage, query: string) {
  return [page.title, page.content, page.next_step, ...page.stickies.map(card => card.text), ...page.nodes.map(node => node.text)].join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
}
export function removeFlowNode(page: NotePage, id: string): NotePage {
  return { ...page, nodes: page.nodes.filter(node => node.id !== id), edges: page.edges.filter(edge => edge.from !== id && edge.to !== id) };
}
export function flowConnection(a: FlowNode, b: FlowNode) {
  const horizontal = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
  const forward = horizontal ? b.x >= a.x : b.y >= a.y;
  const x1 = a.x + (horizontal ? (forward ? 180 : 0) : 90);
  const y1 = a.y + (horizontal ? 38 : (forward ? 76 : 0));
  const x2 = b.x + (horizontal ? (forward ? 0 : 180) : 90);
  const y2 = b.y + (horizontal ? 38 : (forward ? 0 : 76));
  const bend = forward ? 55 : -55;
  return { path: horizontal ? `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}` : `M${x1},${y1} C${x1},${y1 + bend} ${x2},${y2 - bend} ${x2},${y2}`, x: (x1 + x2) / 2, y: (y1 + y2) / 2 - 9 };
}
