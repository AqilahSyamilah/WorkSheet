import test from 'node:test';
import assert from 'node:assert/strict';
import { newNote, noteSearch, removeFlowNode } from '../lib/notes.ts';

test('note search finds reminders and steps; removing a node removes only its connections', () => {
  const note = { ...newNote('owner'), title: 'Pipeline', next_step: 'Validate tables',
    stickies: [{ id: 's', text: 'Duplicate rows', color: 'butter' }],
    nodes: [{ id: 'a', text: 'Bronze', x: 20, y: 30, kind: 'step' }, { id: 'b', text: 'Silver', x: 220, y: 30, kind: 'step' }, { id: 'c', text: 'Gold', x: 420, y: 30, kind: 'step' }],
    edges: [{ id: 'ab', from: 'a', to: 'b', label: '' }, { id: 'bc', from: 'b', to: 'c', label: '' }] };
  for (const term of ['pipeline', 'VALIDATE', 'duplicate', 'silver']) assert.equal(noteSearch(note, term), true);
  assert.equal(noteSearch(note, 'missing'), false);
  const removed = removeFlowNode(note, 'a');
  assert.deepEqual(removed.edges.map(edge => edge.id), ['bc']);
  assert.deepEqual(removed.nodes.map(node => node.id), ['b', 'c']);
  assert.equal(note.nodes.length, 3);
});
