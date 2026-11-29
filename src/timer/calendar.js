/** Google Calendar events for a finished note, plus an offline queue. */

import { localIso, deviceTz } from '../activity/activity-core.js';

export const CALENDAR_KEY = 'go-timer.calendar.v1';
export const CALENDAR_QUEUE_KEY = 'go-timer.calendar-queue.v1';
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';

export function loadCalendarSettings(store = globalThis.localStorage) {
  try {
    const data = JSON.parse(store?.getItem(CALENDAR_KEY) || '{}');
    return {
      clientId: String(data.clientId || ''),
      accessToken: String(data.accessToken || ''),
      expiresAt: Number(data.expiresAt) || 0,
    };
  } catch {
    return { clientId: '', accessToken: '', expiresAt: 0 };
  }
}

export function saveCalendarSettings(settings, store = globalThis.localStorage) {
  try { store?.setItem(CALENDAR_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
}

export function tokenIsFresh(settings, now = Date.now()) {
  return !!(settings.accessToken && settings.expiresAt > now + 30_000);
}

/** Private, free, no reminders, no guests. Times are the real start and end. */
export function calendarEventBody({ note, startedMs, endedMs, overtimeMs = 0, tz = deviceTz() }) {
  const start = Math.min(startedMs, endedMs);
  const end = Math.max(endedMs, start + 1000);
  const body = {
    summary: String(note || '').trim().slice(0, 80),
    start: { dateTime: localIso(start, tz) },
    end: { dateTime: localIso(end, tz) },
    visibility: 'private',
    transparency: 'transparent',
    reminders: { useDefault: false },
  };
  if (overtimeMs > 0) {
    const seconds = Math.round(overtimeMs / 1000);
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    body.description = `Overtime ${m}:${String(s).padStart(2, '0')}`;
  }
  return body;
}

export function loadCalendarQueue(store = globalThis.localStorage) {
  try {
    const list = JSON.parse(store?.getItem(CALENDAR_QUEUE_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function enqueueCalendar(item, store = globalThis.localStorage) {
  const note = String(item.note || '').trim();
  if (!note) return loadCalendarQueue(store);
  const next = [...loadCalendarQueue(store), {
    id: item.id,
    note,
    startedMs: item.startedMs,
    endedMs: item.endedMs,
    overtimeMs: Math.max(0, Math.round(item.overtimeMs || 0)),
  }];
  try { store?.setItem(CALENDAR_QUEUE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  return next;
}

/**
 * Send queued notes. Items stay queued when there is no token or the network fails.
 * A 401 means the sign-in expired.
 */
export async function flushCalendarQueue({ store = globalThis.localStorage, fetchImpl = globalThis.fetch, token, now = Date.now(), tz = deviceTz() } = {}) {
  const settings = token ? { accessToken: token, expiresAt: now + 60_000 } : loadCalendarSettings(store);
  const queue = loadCalendarQueue(store);
  if (!queue.length) return { sent: 0, left: 0, auth: tokenIsFresh(settings, now) };
  if (!tokenIsFresh(settings, now) || typeof fetchImpl !== 'function') {
    return { sent: 0, left: queue.length, auth: false };
  }
  const left = [];
  let sent = 0;
  let auth = true;
  for (const item of queue) {
    if (!auth) { left.push(item); continue; }
    try {
      const res = await fetchImpl('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${settings.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(calendarEventBody({ ...item, tz })),
      });
      if (res.status === 401 || res.status === 403) {
        auth = false;
        left.push(item);
        continue;
      }
      if (!res.ok) { left.push(item); continue; }
      sent += 1;
    } catch {
      left.push(item);
    }
  }
  try { store?.setItem(CALENDAR_QUEUE_KEY, JSON.stringify(left)); } catch { /* ignore */ }
  if (!auth) saveCalendarSettings({ ...loadCalendarSettings(store), accessToken: '', expiresAt: 0 }, store);
  return { sent, left: left.length, auth };
}
