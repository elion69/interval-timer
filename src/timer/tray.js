// tray.js: one quiet, ongoing notification in the Android pull-down tray while the app is
// running something, or is open in the background. Tapping it brings the app back (see the
// notificationclick handler in sw.js). The same file is used by the Interval Timer, the
// Metronome and the Counter.
//
// It never makes a sound or buzzes: the text is updated in place (same tag, silent, no
// renotify), so it reads like a status line rather than an alert.

export function createTray({ tag, icon = './icons/icon-192.png', badge = './icons/badge-96.png' } = {}) {
  const supported = typeof Notification !== 'undefined'
    && typeof navigator !== 'undefined'
    && 'serviceWorker' in navigator;
  let shown = '';
  let reg = null;

  async function registration() {
    if (!supported) return null;
    if (reg) return reg;
    try {
      reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
      ]);
    } catch {
      reg = null;
    }
    return reg;
  }

  function allowed() {
    return supported && Notification.permission === 'granted';
  }

  /** Ask once, from a tap. Returns true when notifications are allowed. */
  async function ask() {
    if (!supported) return false;
    if (Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        /* the browser said no */
      }
    }
    return allowed();
  }

  /** Show or update the tray line. Same text as last time does nothing. */
  async function show(title, body) {
    if (!allowed()) return false;
    const key = `${title}\n${body}`;
    if (key === shown) return true;
    const r = await registration();
    if (!r) return false;
    try {
      await r.showNotification(title, {
        tag,
        body,
        icon: new URL(icon, location.href).href,
        badge: new URL(badge, location.href).href,
        silent: true,
        renotify: false,
        requireInteraction: true,
        data: { url: location.href },
      });
      shown = key;
      return true;
    } catch {
      return false;
    }
  }

  async function clear() {
    shown = '';
    const r = await registration();
    if (!r) return;
    try {
      const list = await r.getNotifications({ tag });
      for (const n of list) n.close();
    } catch {
      /* nothing to close */
    }
  }

  /** Forget what was shown, so the next show() redraws it (e.g. after it was swiped away). */
  function reset() {
    shown = '';
  }

  return {
    supported,
    allowed,
    ask,
    show,
    clear,
    reset,
    get permission() {
      return supported ? Notification.permission : 'unsupported';
    },
  };
}

/** "7:52 AM" for a time `ms` from now. */
export function clockIn(ms, now = Date.now()) {
  try {
    return new Date(now + ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

const PHASE_NAMES = { work: 'Work', rest: 'Rest', warmup: 'Warm-up', countdown: 'Countdown' };

/**
 * What the Android media card (the big player in the pull-down) shows for one timer:
 * title "Round 5 of 10 · Work", artist "<name> · ends 8:41 AM", and the phase's own
 * progress bar. Returns null when nothing is running.
 */
export function mediaInfo(snap, name = '', now = Date.now()) {
  if (!snap || (snap.status !== 'running' && snap.status !== 'paused')) return null;
  const paused = snap.status === 'paused';
  let title;
  let position = null;
  if (snap.mode === 'stopwatch') {
    title = 'Stopwatch';
  } else if (snap.phase?.type === 'overtime') {
    title = 'Done · counting up';
  } else {
    const type = snap.phase?.type;
    const phase = PHASE_NAMES[type] || snap.phase?.label || 'Timer';
    let round = '';
    if (snap.mode !== 'countdown') {
      if (type === 'warmup') round = snap.rounds ? `${snap.rounds} rounds` : '';
      else round = snap.rounds ? `Round ${snap.round || 1} of ${snap.rounds}` : `Round ${snap.round || 1}`;
    }
    title = type === 'warmup' ? [phase, round].filter(Boolean).join(' · ') : [round, phase].filter(Boolean).join(' · ');
    const durationMs = snap.phase?.durationMs || 0;
    if (!paused && durationMs > 0) {
      position = {
        duration: durationMs / 1000,
        position: Math.min(Math.max(0, snap.phase.elapsedMs || 0), durationMs) / 1000,
        playbackRate: 1,
      };
    }
  }
  if (paused) title = `Paused · ${title}`;
  const ends = !paused && snap.totalRemainingMs != null ? `ends ${clockIn(snap.totalRemainingMs, now)}` : '';
  const artist = [name, ends].filter(Boolean).join(' · ') || 'Interval Timer';
  return { title, artist, album: 'Interval Timer', position };
}
