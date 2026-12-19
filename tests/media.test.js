import assert from 'node:assert/strict';
import test from 'node:test';
import { createIntervalTimer } from '../src/timer/engine.js';
import { mediaInfo } from '../src/timer/tray.js';

function timerAt(config, elapsedMs) {
  let now = 1_000_000;
  const timer = createIntervalTimer(config, { now: () => now, schedule: () => 1, clear: () => {} });
  timer.start();
  now += elapsedMs;
  timer.sync();
  return timer;
}

const intervals = { mode: 'interval', workMs: 30_000, restMs: 10_000, warmupMs: 0, rounds: 10 };

test('media card shows the round out of the total and the phase', () => {
  const snap = timerAt(intervals, 4 * 40_000 + 5_000).getSnapshot();
  const info = mediaInfo(snap, 'Breath');
  assert.equal(info.title, 'Round 5 of 10 · Work');
  assert.match(info.artist, /^Breath · ends /);
  assert.equal(info.position.duration, 30);
  assert.equal(info.position.position, 5);
});

test('media card shows rest with its round', () => {
  const snap = timerAt(intervals, 5 * 40_000 + 32_000).getSnapshot();
  assert.equal(mediaInfo(snap, 'Breath').title, 'Round 6 of 10 · Rest');
});

test('media card says paused and drops the moving bar', () => {
  const timer = timerAt(intervals, 5_000);
  timer.pause();
  const info = mediaInfo(timer.getSnapshot(), 'Breath');
  assert.equal(info.title, 'Paused · Round 1 of 10 · Work');
  assert.equal(info.position, null);
});

test('media card is empty when nothing runs', () => {
  assert.equal(mediaInfo(null), null);
});
