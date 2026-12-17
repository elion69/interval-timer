import { formatPart, formatShort } from './format.js';

/** Phase presentation shared by the standalone app and future embeds. */
export const PHASES = {
  work: { label: 'go', color: '#FF2B73' },
  rest: { label: 'rest', color: '#1EE08A' },
  warmup: { label: 'warm', color: '#FFAA1A' },
  countdown: { label: 'timer', color: '#00B3E6' },
  overtime: { label: 'overtime', color: '#FFB020' },
  stopwatch: { label: 'stop', color: '#F4F4F5' },
  done: { label: 'done', color: '#F2F2F2' },
};

export const DEFAULT_CONFIG = {
  mode: 'interval',
  workMs: 60_000,
  restMs: 0,
  warmupMs: 0,
  rounds: 100,
  durationMs: 60_000,
};

export const BUILTIN_PRESETS = [
  {
    id: '1m',
    name: '1 min work',
    short: '1M',
    builtin: true,
    config: { mode: 'interval', workMs: 60_000, restMs: 0, warmupMs: 0, rounds: 100, durationMs: 60_000 },
  },
  {
    id: '30-30',
    name: '30 / 30',
    short: '30/30',
    builtin: true,
    config: { mode: 'interval', workMs: 30_000, restMs: 30_000, warmupMs: 0, rounds: 10, durationMs: 30_000 },
  },
  {
    id: 'tabata',
    name: 'Tabata',
    short: 'Tabata',
    builtin: true,
    config: { mode: 'interval', workMs: 20_000, restMs: 10_000, warmupMs: 0, rounds: 8, durationMs: 20_000 },
  },
  {
    id: 'emom',
    name: 'EMOM 10',
    short: 'EMOM',
    builtin: true,
    config: { mode: 'interval', workMs: 60_000, restMs: 0, warmupMs: 0, rounds: 10, durationMs: 60_000 },
  },
  {
    id: '5min',
    name: '5:00',
    short: '5:00',
    builtin: true,
    config: { mode: 'countdown', workMs: 60_000, restMs: 0, warmupMs: 0, rounds: 1, durationMs: 300_000 },
  },
  {
    id: '5x10',
    name: '5:00 x 10',
    short: '5x10',
    builtin: true,
    config: { mode: 'interval', workMs: 300_000, restMs: 0, warmupMs: 0, rounds: 10, durationMs: 300_000 },
  },
  {
    id: '20-5',
    name: '20 on / 5 off',
    short: '20/5',
    builtin: true,
    config: { mode: 'interval', workMs: 1_200_000, restMs: 300_000, warmupMs: 0, rounds: 4, durationMs: 1_200_000 },
  },
  {
    id: 'stopwatch',
    name: 'Stopwatch',
    short: 'Stop',
    builtin: true,
    config: { mode: 'stopwatch', workMs: 60_000, restMs: 0, warmupMs: 0, rounds: 1, durationMs: 60_000 },
  },
];

export function configsEqual(a, b) {
  if (!a || !b) return false;
  return a.mode === b.mode
    && a.workMs === b.workMs
    && a.restMs === b.restMs
    && a.warmupMs === b.warmupMs
    && a.rounds === b.rounds
    && a.durationMs === b.durationMs;
}

export function chipLabel(config, presets = BUILTIN_PRESETS) {
  const match = presets.find((preset) => configsEqual(preset.config, config));
  if (match) return match.short;
  if (!config) return 'Custom';
  if (config.mode === 'stopwatch') return 'Stop';
  if (config.mode === 'countdown') return formatShort(config.durationMs);
  if (config.restMs > 0) return `${formatPart(config.workMs)}/${formatPart(config.restMs)}`;
  return formatShort(config.workMs);
}

/** Clock-style time for workout names: 6:00, 0:30, 1:05:00. */
export function timeName(ms) {
  const s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

function onOffPart(ms) {
  const s = Math.round((Number(ms) || 0) / 1000);
  return s >= 60 && s % 60 === 0 ? String(s / 60) : timeName(ms);
}

/** The name a workout gets when nobody typed one — it describes the settings. */
export function autoName(config) {
  if (!config) return 'Custom';
  if (config.mode === 'stopwatch') return 'Stopwatch';
  if (config.mode === 'countdown') return timeName(config.durationMs);
  if (config.restMs > 0) return `${onOffPart(config.workMs)} on / ${onOffPart(config.restMs)} off`;
  if (config.rounds == null) return `${timeName(config.workMs)} repeating`;
  return `${timeName(config.workMs)} x ${config.rounds}`;
}

/**
 * Keep a workout's name in step with its settings while it's being edited.
 * A name that just describes the old settings ("5:00", "5:00 x 10") is rewritten for the new ones;
 * a time or round count inside a custom name is swapped; anything else is left alone.
 */
export function followName(name, from, to) {
  const current = String(name || '');
  if (!from || !to) return current;
  if (!current.trim() || current === autoName(from)) return autoName(to);
  if (from.mode !== to.mode) return current;
  let out = current;
  const key = to.mode === 'countdown' ? 'durationMs' : 'workMs';
  if (to.mode !== 'stopwatch' && from[key] !== to[key]) {
    const oldTime = timeName(from[key]);
    if (out.includes(oldTime)) out = out.split(oldTime).join(timeName(to[key]));
  }
  if (to.mode === 'interval' && from.rounds != null && to.rounds != null && from.rounds !== to.rounds) {
    out = out.replace(new RegExp(`(\\bx ?)${from.rounds}\\b`), `$1${to.rounds}`);
  }
  return out;
}

/** Short chip text for a saved workout. */
export function shortFor(name, config) {
  return name.length <= 10 ? name : chipLabel(config, []);
}

/**
 * Built-ins in their usual order, with any the user edited swapped in place,
 * then the user's own workouts.
 */
export function mergePresets(customPresets = [], hiddenBuiltins = []) {
  const out = [];
  for (const builtin of BUILTIN_PRESETS) {
    const edited = customPresets.find((preset) => preset.replaces === builtin.id);
    if (edited) out.push(edited);
    else if (!hiddenBuiltins.includes(builtin.id)) out.push(builtin);
  }
  const builtinIds = new Set(BUILTIN_PRESETS.map((preset) => preset.id));
  for (const preset of customPresets) {
    if (!preset.replaces || !builtinIds.has(preset.replaces)) out.push(preset);
  }
  return out;
}

/**
 * Apply a saved order. An empty order leaves the list as it is, so existing
 * presets stay put until someone moves them. Ids that are no longer in the
 * list are skipped. Presets that are not in the order yet (a new save) stay
 * in their current relative order, after the ones that were ordered.
 */
export function orderPresets(list, order) {
  if (!Array.isArray(order) || order.length === 0) return list.slice();
  const byId = new Map(list.map((preset) => [preset.id, preset]));
  const seen = new Set();
  const out = [];
  for (const id of order) {
    const preset = byId.get(id);
    if (!preset || seen.has(preset.id)) continue;
    seen.add(preset.id);
    out.push(preset);
  }
  for (const preset of list) {
    if (!seen.has(preset.id)) out.push(preset);
  }
  return out;
}

/** Move the id at fromIndex into toIndex. Out-of-range or a no-op returns a copy. */
export function reorderIds(ids, fromIndex, toIndex) {
  const next = ids.slice();
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= next.length || toIndex >= next.length || fromIndex === toIndex) {
    return next;
  }
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}
