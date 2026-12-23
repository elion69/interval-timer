# Interval Timer

A phone-first interval timer for Lorn Allison. It runs in the browser, installs as an app, and works offline. There is no account and no server.

Three modes:

- **Countdown** — one duration, then it stops.
- **Intervals** — work, rest, an optional warm-up, and a fixed or unlimited number of rounds.
- **Stopwatch** — counts up, with laps. The ring sweeps once a minute.

The ring moves clockwise with the current interval. Pink is work (`go`), green is rest, amber is warm-up, blue is a plain countdown. The number on the ring is the round you're on, counting up from 1 (0 during warm-up). The thin clock at the top is the total time left (or elapsed, when rounds are unlimited).

Timing uses the wall clock, not `setInterval` ticks, so locking the phone or switching apps does not make it drift. A running session is remembered in `localStorage` and continues if the page is opened again.

The **+** button starts another timer without stopping the one on screen. The big ring is the timer you're looking at. The others sit in a stack underneath, each with its own ring, play, skip, and beep. A stopwatch can run next to an interval. Up to six at once. Tap a row to bring that timer up front.

Tap a time (work, rest, warm-up, or countdown) and type it. Digits fill from the right, so `2000` is 20:00. The 20:00 and 5:00 chips are still there.

## Live site

https://elion69.github.io/interval-timer/

Pushing `main` to `github.com/elion69/interval-timer` runs the Pages workflow and republishes that same URL. Updates that only change `remote/command.json` do not rebuild the site.

## Remote start

While the page is open it checks a public command file about every 5 seconds. A command runs once and is ignored if it is more than 2 minutes old. The timer still works with no connection.

From a machine logged into GitHub as someone who can push to the repo:

```bash
scripts/send-command.sh start "20 on / 5 off"
scripts/send-command.sh pause
scripts/send-command.sh stop
```

Or reply to the agent: `start 20 on / 5 off`.

## Run it

```bash
npm install
npm test
npm run build
npm run preview
```

Open http://127.0.0.1:43123 on your computer, or the same address from your phone if you're on the same network (`npm run dev` is the same port with live reload).

## Install on Android

1. Open the page in **Chrome**.
2. Tap the Chrome menu (⋮).
3. Tap **Install app** or **Add to Home screen**.
4. Open **Interval** from the home screen. It is fullscreen, and after that first visit it loads with no connection.

If Chrome doesn't offer install, the page was opened in a browser that doesn't support installable apps (an in-app browser, for example). Use Chrome.

The speaker button mutes the beeps. The phone still vibrates on phase changes when the browser allows it. The screen stays awake while a timer is running, on phones that support the Wake Lock API.

Beeps are synthesized with the Web Audio API. There are no sound files.

## Sound & voice

Open it from Setup → **Sound & voice**, or long-press the speaker button.

- **Countdown** marks the last three seconds before every switch (work → rest, rest → work, and the finish): **Voice 3-2-1** speaks the numbers, **Clicks** plays three sharp clicks, **Off** stays quiet. If the phone's speech voice doesn't start, a click plays instead.
- **Announce rounds** says "Round 1", "Round 2"… and "Last round" on the final one, then "Done".
- **Work starts / Rest starts** each pick from Boxing bell, Air horn, Double beep, Whistle, Buzzer, Chime, or Classic (the old soft beep). ▶ previews.
- **Volume** sets the timer's level (the phone's media volume still applies on top).
- **Pause other audio while a timer runs** (off by default). Off (sharing): the first Start plays a silent clip longer than five seconds, which gives the page an Android media card. That card is what lets Android keep the page running and audible behind other apps (Android 17 mutes background apps without a foreground service, and Chrome only runs one while a page has an active card). The speaker is asked for once, at that first tap, and never again: when Instagram or a video takes it, the card stays up because the page still declares `playbackState = 'playing'`, and the cues play alongside as Web Audio. Do not add a retry here; re-asking is what pauses videos. Music already playing at the first Start may pause once. On (exclusive): the timer holds the speaker, takes it back when it is lost, and sets `navigator.audioSession` to `playback`, so other apps pause or get quieter until you stop or mute the timer.
- **In the background:** while a timer runs, its bells, beeps, clicks and finish sound for the next 10 minutes are queued ahead on the phone's audio clock, so they play on time even when you switch to another app or lock the screen. The voice is recorded too (a female voice made with the open-source Piper text-to-speech: "One", "Two", "Three", "Round 1" to "Round 100", "Last round", "Done", in `public/voice/`), so it is queued the same way and keeps talking in the background. The phone's own speech voice is only a fallback, for example past round 100. That fallback is the phone's speech engine, not the page's audio, so Android can still fade it.
- **Keep running with the screen off** plays an inaudible 30 Hz tone (about -62 dBFS) through Web Audio while a timer runs. Chrome freezes a background page after five minutes of silence, and it counts anything under -72 dBFS as silence. It does not take the speaker from other apps.

Voice uses the Web Speech API (the phone's own text-to-speech). The voice and the chosen sounds belong to the timer in front; extra timers keep their distinct short beeps. Mute silences sound and voice; vibration stays on. All of these settings are saved on the phone.

## Presets

Built in, and stored with anything you save from the setup sheet:

| Preset | What it is |
| --- | --- |
| 1M | 1:00 work, no rest, 100 rounds |
| 30/30 | 30s work, 30s rest, 10 rounds |
| Tabata | 20s / 10s, 8 rounds |
| EMOM | 1:00 work, no rest, 10 rounds |
| 5M | a 5 minute countdown |

The last setup you used is restored the next time you open the app. Rest is not added after the final round.

## Embed the engine

`src/timer/engine.js` has no DOM, audio, or storage. The standalone screen is `mountTimer`. Both are exported from `src/timer/index.js`.

```js
import { createIntervalTimer } from './src/timer/engine.js';

const timer = createIntervalTimer({
  mode: 'interval',
  workMs: 30_000,
  restMs: 30_000,
  warmupMs: 0,
  rounds: 10, // null = unlimited
});

timer.onPhaseChange((snap) => {
  // snap.phase.label, snap.phase.remainingMs, snap.roundsRemaining, snap.totalRemainingMs
});
timer.on('cue', (cue) => {
  // { kind: 'phase' | 'tick' | 'complete', second?, phase }
});

timer.start();
timer.pause();
timer.resume();
timer.skip();
timer.restart();
timer.getSnapshot();

// Several at once. Each engine keeps its own timestamp.
import { createTimerRack } from './src/timer/rack.js';
const rack = createTimerRack();
const intervals = rack.add({ mode: 'interval', workMs: 1_200_000, restMs: 300_000, rounds: 4 }, { label: '20/5' });
const countdown = rack.add({ mode: 'countdown', durationMs: 600_000 }, { label: '10:00' });
intervals.timer.start();
countdown.timer.start();
rack.on('cue', ({ cue, voice }) => { /* voice 0–3 is a different beep */ });
```

Pass `{ now, schedule, clear }` as the second argument to drive the clock in tests. Call `sync()` when the tab becomes visible. `restore({ elapsedMs, running })` continues a saved session without beeping.

To drop the whole screen into another page:

```js
import { mountTimer } from './src/timer/mount.js';
import './src/styles.css';

const ui = mountTimer(document.querySelector('#timer'));
ui.timer.pause();
ui.destroy();
```
