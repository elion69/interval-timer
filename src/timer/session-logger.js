// session-logger.js — watches the rack's status changes and writes ONE "session" event per real workout
// to the Activity Ledger (shared outbox with Counter). A start-and-stop under 30 seconds isn't logged.
import { sessionEvent } from '../activity/activity-core.js';

const OPEN_KEY = 'activity.open-sessions.v1';

export function createSessionLogger({ rack, log, labelOf = () => '', noteOf = () => '', onSession = () => {}, now = () => Date.now(), minActiveS = 30, store = globalThis.localStorage }) {
  // Open sessions survive a reload, so a workout that spans an app restart is still one session.
  const open = new Map(Object.entries(read()));

  function read() {
    try { return JSON.parse((store && store.getItem(OPEN_KEY)) || '{}'); } catch { return {}; }
  }
  function save() {
    try { store && store.setItem(OPEN_KEY, JSON.stringify(Object.fromEntries(open))); } catch { /* storage full: logging still works this run */ }
  }

  function brief(snap) {
    return {
      mode: snap.mode,
      round: snap.round,
      rounds: snap.rounds,
      workMs: snap.config?.workMs,
      restMs: snap.config?.restMs,
      elapsed: snap.totalElapsedMs,
      overtimeMs: snap.overtimeMs || 0,
      durationMs: snap.totalDurationMs,
      lapSplitsMs: Array.isArray(snap.laps) ? snap.laps.map((lap) => Math.round(lap.splitMs)) : [],
    };
  }

  function onChange({ id, snap }) {
    const t = now();
    const s = open.get(id);
    if (snap.status === 'running') {
      if (!s) open.set(id, { startedMs: t, startElapsed: snap.totalElapsedMs ?? null, pausedMs: 0, pauseStart: null, label: labelOf(id), last: brief(snap) });
      else if (s.pauseStart != null) { s.pausedMs += t - s.pauseStart; s.pauseStart = null; }
      const cur = open.get(id);
      if ((snap.overtimeMs || 0) > 0 && cur.alarmMs == null) {
        cur.pausedBeforeAlarm = cur.pausedMs;
        cur.alarmMs = t - snap.overtimeMs;
      }
      cur.last = brief(snap);
      save();
    } else if (snap.status === 'paused') {
      if (s && s.pauseStart == null) { s.pauseStart = t; s.last = brief(snap); save(); }
    } else if (snap.status === 'idle' && s) {
      finish(id, s, t, false); // stopped or reconfigured before the end
    }
  }

  function onComplete({ id, snap }) {
    const s = open.get(id);
    if (!s) return;
    if (s.alarmMs == null && (snap.overtimeMs || 0) > 0) {
      s.pausedBeforeAlarm = s.pausedMs;
      s.alarmMs = now() - snap.overtimeMs;
    }
    s.last = brief(snap);
    finish(id, s, now(), true);
  }

  function finish(id, s, t, completed) {
    open.delete(id);
    save();
    if (s.pauseStart != null) s.pausedMs += t - s.pauseStart;
    const overtimeMs = s.alarmMs != null
      ? Math.max(0, t - s.alarmMs - Math.max(0, s.pausedMs - (s.pausedBeforeAlarm || 0)))
      : 0;
    // A finished workout ends when the timer's own clock says so, even if the phone noticed late (screen off).
    // Overtime keeps the real stop time so the extra minutes are not trimmed off.
    const l0 = s.last || {};
    if (!s.alarmMs && completed && l0.elapsed != null && s.startElapsed != null) {
      t = Math.min(t, s.startedMs + s.pausedMs + Math.max(0, l0.elapsed - s.startElapsed));
    }
    const l = s.last || {};
    const endedMs = s.alarmMs || t;
    const pausedForTimed = s.alarmMs != null ? (s.pausedBeforeAlarm || 0) : s.pausedMs;
    const activeS = Math.max(0, (endedMs - s.startedMs - pausedForTimed) / 1000);
    const note = String(noteOf(id) || '').trim().slice(0, 80);
    const record = {
      timerId: id,
      note,
      startedMs: s.startedMs,
      endedMs,
      pausedMs: pausedForTimed,
      activeS,
      overtimeMs,
      completed,
      label: labelOf(id) || s.label || l.mode || '',
      mode: l.mode,
      workS: l.workMs != null ? l.workMs / 1000 : null,
      restS: l.restMs != null ? l.restMs / 1000 : null,
      roundsDone: completed ? (l.rounds ?? l.round ?? 0) : Math.max(0, (l.round || 1) - 1),
      roundsPlanned: l.rounds ?? null,
      laps: (l.lapSplitsMs || []).length,
      lapSplitsMs: l.lapSplitsMs || [],
    };
    try { onSession(record); } catch { /* history must not stop the timer */ }
    if (!completed && activeS < minActiveS) return; // a quick start-and-stop is not a workout
    log(sessionEvent({
      workout: record.label,
      mode: record.mode,
      startedMs: record.startedMs,
      endedMs: record.endedMs,
      pausedMs: record.pausedMs,
      roundsDone: record.roundsDone,
      roundsPlanned: record.roundsPlanned,
      completed,
      workS: record.workS,
      restS: record.restS,
      extra: {
        ...(note ? { note } : {}),
        ...(overtimeMs > 0 ? { overtime_s: Math.round(overtimeMs / 1000) } : {}),
        ...(record.laps ? { laps: record.laps, lap_splits_s: record.lapSplitsMs.map((ms) => Math.round(ms / 100) / 10).join(' ') } : {}),
      },
    }));
  }

  const offs = [rack.on('change', onChange), rack.on('complete', onComplete)];
  return { destroy() { offs.forEach((off) => off && off()); }, openCount: () => open.size };
}
