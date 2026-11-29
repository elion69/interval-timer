import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarEventBody, enqueueCalendar, flushCalendarQueue, loadCalendarQueue, saveCalendarSettings } from '../src/timer/calendar.js';

function mem() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

test('a note becomes a private free event with no reminders', () => {
  const body = calendarEventBody({
    note: 'stretching',
    startedMs: Date.parse('2026-11-29T08:00:00Z'),
    endedMs: Date.parse('2026-11-29T08:20:00Z'),
    tz: 'UTC',
  });
  assert.equal(body.summary, 'stretching');
  assert.equal(body.visibility, 'private');
  assert.equal(body.transparency, 'transparent');
  assert.deepEqual(body.reminders, { useDefault: false });
  assert.equal(body.attendees, undefined);
  assert.equal(body.start.dateTime.startsWith('2026-11-29T08:00:00'), true);
  assert.ok(body.end.dateTime.startsWith('2026-11-29T08:20:00'));
});

test('the queue waits without a token and sends when one is fresh', async () => {
  const store = mem();
  enqueueCalendar({ id: 'a', note: 'breathwork', startedMs: 1_000, endedMs: 61_000 }, store);
  enqueueCalendar({ id: 'b', note: '', startedMs: 1, endedMs: 2 }, store);
  assert.equal(loadCalendarQueue(store).length, 1);
  const held = await flushCalendarQueue({ store, fetchImpl: async () => { throw new Error('offline'); }, now: 5_000 });
  assert.equal(held.sent, 0);
  assert.equal(held.left, 1);

  saveCalendarSettings({ clientId: 'x', accessToken: 'tok', expiresAt: 100_000 }, store);
  const calls = [];
  const sent = await flushCalendarQueue({
    store,
    now: 10_000,
    fetchImpl: async (url, opts) => {
      calls.push(JSON.parse(opts.body));
      assert.equal(opts.headers.Authorization, 'Bearer tok');
      return { ok: true, status: 200 };
    },
  });
  assert.equal(sent.sent, 1);
  assert.equal(sent.left, 0);
  assert.equal(calls[0].summary, 'breathwork');
  assert.equal(loadCalendarQueue(store).length, 0);
});
