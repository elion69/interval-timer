/** Activity notes and the on-phone history of finished timer series. */

export const NOTES_KEY = 'go-timer.series-notes.v1';
export const HISTORY_KEY = 'go-timer.session-history.v1';
export const STARTER_NOTES = ['stretching', 'inversion table', 'breathwork'];
const MAX_HISTORY = 80;
const MAX_NOTE = 80;

function readJson(store, key, fallback) {
  try {
    const raw = store?.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(store, key, value) {
  try { store?.setItem(key, JSON.stringify(value)); } catch { /* private mode or full disk */ }
}

export function loadSeriesNotes(store = globalThis.localStorage) {
  const data = readJson(store, NOTES_KEY, {});
  return data && typeof data === 'object' ? data : {};
}

export function saveSeriesNotes(notes, store = globalThis.localStorage) {
  writeJson(store, NOTES_KEY, notes);
}

export function cleanNote(text) {
  return String(text || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE);
}

export function loadHistory(store = globalThis.localStorage) {
  const list = readJson(store, HISTORY_KEY, []);
  return Array.isArray(list) ? list : [];
}

function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `s-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/** Newest first. */
export function addHistoryEntry(record, store = globalThis.localStorage) {
  const entry = {
    id: newId(),
    note: cleanNote(record.note),
    startedMs: record.startedMs,
    endedMs: record.endedMs,
    durationMs: Math.max(0, Math.round((record.activeS || 0) * 1000)),
    label: String(record.label || '').slice(0, 40),
    mode: record.mode || '',
    workS: record.workS,
    restS: record.restS,
    roundsDone: record.roundsDone ?? 0,
    roundsPlanned: record.roundsPlanned ?? null,
    completed: !!record.completed,
    overtimeMs: Math.max(0, Math.round(record.overtimeMs || 0)),
    ...(record.laps ? { laps: record.laps, lapSplitsMs: (record.lapSplitsMs || []).slice(0, 100) } : {}),
  };
  const next = [entry, ...loadHistory(store)].slice(0, MAX_HISTORY);
  writeJson(store, HISTORY_KEY, next);
  return entry;
}

export function deleteHistoryEntry(id, store = globalThis.localStorage) {
  const next = loadHistory(store).filter((entry) => entry.id !== id);
  writeJson(store, HISTORY_KEY, next);
  return next;
}

/** Recent notes he has actually used, then the starter words he doesn't have to retype. */
export function noteChoices(history = [], limit = 6) {
  const seen = new Set();
  const out = [];
  for (const entry of history) {
    const note = cleanNote(entry.note);
    const key = note.toLowerCase();
    if (!note || seen.has(key)) continue;
    seen.add(key);
    out.push(note);
    if (out.length >= limit) return out;
  }
  for (const starter of STARTER_NOTES) {
    if (seen.has(starter.toLowerCase())) continue;
    out.push(starter);
    if (out.length >= limit) break;
  }
  return out;
}
