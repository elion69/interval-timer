import assert from 'node:assert/strict';
import test from 'node:test';
import { planCue, createEndGate, scheduleElapsed, shouldTakeSpeaker } from '../src/timer/audio.js';
import { roundPhrase } from '../src/timer/voice.js';
import { DEFAULT_PREFS, normalizePrefs } from '../src/timer/prefs.js';
import { normalizeSaved } from '../src/timer/storage.js';
import { AUDIO_SESSION_TYPE, CHROME_SILENCE_DBFS, KEEP_ALIVE_GAIN, FOCUS_LOOP_SECONDS, PERSISTENT_MEDIA_AFTER_SECONDS, SOUND_CHOICES, createFocusHold, focusLoopWav, wavDurationSeconds } from '../src/timer/sounds.js';

const work = (round) => ({ kind: 'phase', phase: { type: 'work', round } });

test('there are at least four sound choices, including the loud ones asked for', () => {
  const ids = SOUND_CHOICES.map((s) => s.id);
  for (const id of ['bell', 'horn', 'double', 'whistle']) assert.ok(ids.includes(id), id);
});

test('round phrases: numbered, and "Last round" on the final one', () => {
  assert.equal(roundPhrase(1, 8), 'Round 1');
  assert.equal(roundPhrase(3, 8), 'Round 3');
  assert.equal(roundPhrase(8, 8), 'Last round');
  assert.equal(roundPhrase(5, null), 'Round 5');
  assert.equal(roundPhrase(1, 1), 'Round 1');
  assert.equal(roundPhrase(0, 8), null);
});

test('3-2-1 is spoken when voice countdown is on, beeped when off', () => {
  const on = planCue({ kind: 'tick', second: 2 }, { prefs: DEFAULT_PREFS });
  assert.deepEqual(on.map((a) => [a.type, a.text]), [['say', '2']]);
  assert.equal(on[0].fallbackTick, true);
  assert.equal(on[0].interrupt, true);
  const clicks = planCue({ kind: 'tick', second: 1 }, { prefs: { ...DEFAULT_PREFS, countdownStyle: 'clicks' } });
  assert.deepEqual(clicks, [{ type: 'tick', last: true }]);
  assert.deepEqual(planCue({ kind: 'tick', second: 2 }, { prefs: { ...DEFAULT_PREFS, countdownStyle: 'off' } }), []);
});

test('work start plays the work sound then announces the round', () => {
  const actions = planCue(work(8), { rounds: 8, prefs: { ...DEFAULT_PREFS, workSound: 'horn' } });
  assert.deepEqual(actions, [
    { type: 'sound', id: 'horn' },
    { type: 'say', text: 'Last round', interrupt: false },
  ]);
  const quiet = planCue(work(3), { rounds: 8, prefs: { ...DEFAULT_PREFS, voiceRounds: false } });
  assert.deepEqual(quiet, [{ type: 'sound', id: 'bell' }]);
});

test('rest start plays the rest sound, no announcement', () => {
  const actions = planCue({ kind: 'phase', phase: { type: 'rest', round: 2 } }, { rounds: 8, prefs: { ...DEFAULT_PREFS, restSound: 'whistle' } });
  assert.deepEqual(actions, [{ type: 'sound', id: 'whistle' }]);
});

test('extra timers keep their own beeps and never speak', () => {
  assert.deepEqual(planCue({ kind: 'tick', second: 3 }, { primary: false }), [{ type: 'legacy' }]);
  assert.deepEqual(planCue(work(2), { primary: false, rounds: 4 }), [{ type: 'legacy' }]);
});

test('prefs are cleaned and survive a save round-trip', () => {
  assert.deepEqual(normalizePrefs({ workSound: 'nope', volume: 7 }), { ...DEFAULT_PREFS, volume: 1 });
  const saved = normalizeSaved({ prefs: { voiceRounds: false, restSound: 'chime', volume: 0.4, keepAlive: false } });
  assert.equal(saved.prefs.voiceRounds, false);
  assert.equal(saved.prefs.restSound, 'chime');
  assert.equal(saved.prefs.volume, 0.4);
  assert.equal(saved.prefs.keepAlive, false);
  assert.equal(saved.prefs.countdownStyle, 'voice');
  assert.equal(normalizeSaved({ prefs: { voiceCountdown: false } }).prefs.countdownStyle, 'clicks');
  assert.deepEqual(normalizeSaved(null).prefs, { ...DEFAULT_PREFS });
});

test('overtime ticks are silent, and the finish sounds once until reset or a new start', () => {
  assert.deepEqual(planCue({ kind: 'tick', second: 3, phase: { type: 'overtime' } }), []);
  assert.deepEqual(planCue({ kind: 'tick', second: 1, phase: { type: 'overtime' } }, { prefs: { ...DEFAULT_PREFS, countdownStyle: 'clicks' } }), []);
  const finish = planCue({ kind: 'complete', phase: { type: 'overtime' } });
  assert.deepEqual(finish.map((a) => a.type), ['finish', 'say']);

  const gate = createEndGate();
  const overtime = { status: 'running', phase: { type: 'overtime' }, totalElapsedMs: 60_000, overtimeMs: 5_000 };
  assert.equal(gate.claim('t1'), true);
  assert.equal(gate.claim('t1'), false);
  gate.observe('t1', { ...overtime, status: 'paused', overtimeMs: 8_000 });
  assert.equal(gate.has('t1'), true);
  gate.observe('t1', overtime);
  assert.equal(gate.has('t1'), true);
  gate.observe('t1', { status: 'idle', phase: { type: 'countdown' }, totalElapsedMs: 0, overtimeMs: 0 });
  assert.equal(gate.has('t1'), false);
  assert.equal(gate.claim('t1'), true);
  gate.observe('t1', { status: 'running', phase: { type: 'countdown' }, totalElapsedMs: 0, overtimeMs: 0 });
  assert.equal(gate.has('t1'), false);
  assert.equal(scheduleElapsed(overtime), 65_000);
  assert.equal(scheduleElapsed({ totalElapsedMs: 12_000, phase: { type: 'countdown' } }), 12_000);
});

test('clicks + round call with no bell: only the voice says the round', () => {
  const prefs = { ...DEFAULT_PREFS, countdownStyle: 'clicks', workSound: 'none' };
  assert.deepEqual(planCue({ kind: 'tick', second: 3 }, { prefs }), [{ type: 'tick', last: false }]);
  assert.deepEqual(planCue(work(3), { rounds: 10, prefs }), [{ type: 'say', text: 'Round 3', interrupt: false }]);
  assert.deepEqual(planCue({ kind: 'phase', phase: { type: 'rest', round: 3 } }, { prefs: { ...prefs, restSound: 'none' } }), []);
});

import { cuesBetween } from '../src/timer/timeline.js';

test('timeline lists every cue ahead: phase starts, 3-2-1 ticks, finish', () => {
  const cfg = { mode: 'interval', workMs: 5000, restMs: 4000, warmupMs: 0, rounds: 2 };
  const list = cuesBetween(cfg, 0, 60000).map((e) => `${e.at}:${e.cue.kind}${e.cue.second ?? ''}:${e.cue.phase.type}${e.cue.phase.round}`);
  assert.deepEqual(list, [
    '0:phase:work1', '2000:tick3:work1', '3000:tick2:work1', '4000:tick1:work1',
    '5000:phase:rest1', '6000:tick3:rest1', '7000:tick2:rest1', '8000:tick1:rest1',
    '9000:phase:work2', '11000:tick3:work2', '12000:tick2:work2', '13000:tick1:work2',
    '14000:complete:done2',
  ]);
});

test('timeline handles unlimited rounds from the middle of a workout', () => {
  const cfg = { mode: 'interval', workMs: 30000, restMs: 10000, warmupMs: 0, rounds: null };
  const list = cuesBetween(cfg, 400000, 445000).filter((e) => e.cue.kind === 'phase');
  assert.deepEqual(list.map((e) => [e.at, e.cue.phase.type, e.cue.phase.round]), [
    [400000, 'work', 11], [430000, 'rest', 11], [440000, 'work', 12],
  ]);
});

import { clipKey, CLIP_KEYS } from '../src/timer/audio.js';
import { existsSync } from 'node:fs';

test('every phrase the timer says has a recorded clip', () => {
  assert.equal(clipKey('3'), 'n3');
  assert.equal(clipKey('Round 42'), 'r42');
  assert.equal(clipKey('Last round'), 'last');
  assert.equal(clipKey('Done'), 'done');
  assert.equal(clipKey('Round 101'), null);
  for (const key of CLIP_KEYS) assert.ok(existsSync(new URL(`../public/voice/${key}.ogg`, import.meta.url)), key);
});

test('the focus clip is long enough that Chrome treats it as playback, not a short duck', () => {
  assert.equal(AUDIO_SESSION_TYPE, 'playback');
  assert.ok(FOCUS_LOOP_SECONDS > PERSISTENT_MEDIA_AFTER_SECONDS);
  const wav = focusLoopWav();
  assert.equal(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
  const seconds = wavDurationSeconds(wav);
  assert.ok(seconds > PERSISTENT_MEDIA_AFTER_SECONDS, `duration ${seconds}`);
  assert.equal(seconds, FOCUS_LOOP_SECONDS);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  let peak = 0;
  for (let i = 44; i < wav.byteLength; i += 2) peak = Math.max(peak, Math.abs(view.getInt16(i, true)));
  assert.equal(peak, 0, 'any non-zero sample hissed on the phone speaker');
});

test('focus hold does nothing harmful where the page has no audio element', () => {
  const hold = createFocusHold();
  hold.setWanted(true);
  hold.kick();
  hold.setWanted(false);
  hold.setWanted(false);
  hold.close();
  assert.equal(hold.wanted, false);
});

test('deleted built-in presets are remembered', () => {
  const saved = normalizeSaved({ hiddenBuiltins: ['tabata', 'tabata', 5] });
  assert.deepEqual(saved.hiddenBuiltins, ['tabata']);
  assert.deepEqual(normalizeSaved(null).hiddenBuiltins, []);
});

test('the timer plays alongside other apps unless told to take the speaker', () => {
  assert.equal(shouldTakeSpeaker(normalizePrefs({}), true), false);
  // Phones with settings saved before this switch existed also get the mixing behaviour.
  assert.equal(shouldTakeSpeaker(normalizeSaved({ prefs: { volume: 0.5 } }).prefs, true), false);
  assert.equal(shouldTakeSpeaker(normalizePrefs({ takeSpeaker: true }), true), true);
  assert.equal(shouldTakeSpeaker(normalizePrefs({ takeSpeaker: true }), false), false);
});

/** A stand-in for the phone: an <audio> element, the page's visibility, and Android's media card. */
function fakePhone() {
  const saved = ['Audio', 'document', 'navigator', 'MediaMetadata'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  const phone = { plays: 0, el: null, handlers: {}, listeners: {}, session: { playbackState: 'none', metadata: null } };
  phone.session.setActionHandler = (name, fn) => { phone.handlers[name] = fn; };
  phone.session.setPositionState = () => {};
  class FakeAudio extends EventTarget {
    constructor() { super(); this.paused = true; this.currentTime = 0; this.readyState = 4; this.duration = FOCUS_LOOP_SECONDS; phone.el = this; }
    setAttribute() {}
    removeAttribute() {}
    load() {}
    play() { phone.plays += 1; this.paused = false; this.currentTime = 1; this.dispatchEvent(new Event('playing')); return Promise.resolve(); }
    pause() { if (this.paused) return; this.paused = true; this.dispatchEvent(new Event('pause')); }
  }
  const doc = new EventTarget();
  doc.visibilityState = 'visible';
  const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  set('Audio', FakeAudio);
  set('document', doc);
  set('navigator', { mediaSession: phone.session });
  set('MediaMetadata', class { constructor(m) { Object.assign(this, m); } });
  phone.show = (state) => { doc.visibilityState = state; doc.dispatchEvent(new Event('visibilitychange')); };
  phone.restore = () => saved.forEach(([k, d]) => (d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k]));
  return phone;
}

test('sharing: a video taking the speaker keeps it, and the card stays up', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const phone = fakePhone();
  t.after(() => phone.restore());
  const hold = createFocusHold();
  hold.setWanted(true, { share: true });
  assert.equal(phone.plays, 1);
  assert.equal(phone.session.playbackState, 'playing');
  phone.show('hidden');
  phone.el.pause(); // Chrome pauses our clip when Instagram takes the speaker
  assert.equal(phone.session.playbackState, 'playing', 'this is what keeps the timer alive in the background');
  hold.setWanted(true, { share: true }); // every cue comes through here
  hold.kick();
  phone.handlers.pause();
  t.mock.timers.tick(60_000);
  phone.show('visible');
  assert.equal(phone.plays, 1, 'asking for the speaker again would pause the video');
  hold.close();
});

test('sharing: the next run revives the card without asking for the speaker', (t) => {
  const phone = fakePhone();
  t.after(() => phone.restore());
  const hold = createFocusHold();
  hold.setWanted(true, { share: true });
  hold.setWanted(false, { share: true });
  assert.equal(phone.session.playbackState, 'paused');
  hold.setWanted(true, { share: true });
  assert.equal(phone.session.playbackState, 'playing');
  assert.equal(phone.plays, 1);
  // Swiped away between runs: the card is gone, so the next start makes a new one.
  hold.setWanted(false, { share: true });
  phone.handlers.stop();
  hold.setWanted(true, { share: true });
  assert.equal(phone.plays, 2);
  hold.close();
});

test('sharing: a start that arrives while another app is in front never takes the speaker', (t) => {
  const phone = fakePhone();
  t.after(() => phone.restore());
  phone.show('hidden');
  const hold = createFocusHold();
  hold.setWanted(true, { share: true });
  assert.equal(phone.plays, 0);
  phone.show('visible');
  assert.equal(phone.plays, 1);
  hold.close();
});

test('exclusive: the timer takes the speaker back', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const phone = fakePhone();
  t.after(() => phone.restore());
  const hold = createFocusHold();
  hold.setWanted(true);
  phone.el.pause();
  t.mock.timers.tick(2000);
  assert.equal(phone.plays, 2);
  hold.close();
});

test('the keep-alive tone is loud enough that Chrome does not call the page silent', () => {
  const dbfs = 20 * Math.log10(KEEP_ALIVE_GAIN / Math.SQRT2);
  assert.ok(dbfs > CHROME_SILENCE_DBFS + 6, `${dbfs}`);
  assert.ok(dbfs < -55, `${dbfs}`);
});
