import assert from 'node:assert/strict';
import test from 'node:test';
import { addHistoryEntry, cleanNote, deleteHistoryEntry, loadHistory, noteChoices } from '../src/timer/notes.js';

function mem() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

test('a finished series is stored newest first and can be deleted', () => {
  const store = mem();
  const older = addHistoryEntry({
    note: 'stretching', startedMs: 1_000, endedMs: 61_000, activeS: 60, label: '5x10', mode: 'interval',
  }, store);
  const newer = addHistoryEntry({
    note: 'breathwork', startedMs: 80_000, endedMs: 200_000, activeS: 120, label: '5:00', mode: 'countdown',
  }, store);
  const list = loadHistory(store);
  assert.equal(list[0].id, newer.id);
  assert.equal(list[1].id, older.id);
  assert.equal(list[0].note, 'breathwork');
  assert.equal(list[0].durationMs, 120_000);
  assert.equal(list[0].label, '5:00');
  assert.equal(deleteHistoryEntry(newer.id, store).length, 1);
  assert.equal(loadHistory(store)[0].note, 'stretching');
});

test('recent notes come before the starter chips', () => {
  assert.deepEqual(noteChoices([]).slice(0, 3), ['stretching', 'inversion table', 'breathwork']);
  const choices = noteChoices([
    { note: 'breathwork' },
    { note: '  inversion   table ' },
    { note: 'breathwork' },
  ]);
  assert.equal(choices[0], 'breathwork');
  assert.equal(choices[1], 'inversion table');
  assert.ok(choices.includes('stretching'));
  assert.equal(cleanNote('  too   many   spaces  '), 'too many spaces');
});
