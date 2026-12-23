/**
 * Loud, synthesized alert sounds on the Web Audio API. No asset files.
 *
 * Everything runs through one chain: sound → master volume → compressor → speakers.
 * The compressor lets the sounds sit near full scale without clipping, which is
 * what makes them carry over music and through a pocket.
 */

export const SOUND_CHOICES = [
  { id: 'bell', name: 'Boxing bell' },
  { id: 'horn', name: 'Air horn' },
  { id: 'double', name: 'Double beep' },
  { id: 'whistle', name: 'Whistle' },
  { id: 'buzzer', name: 'Buzzer' },
  { id: 'chime', name: 'Chime' },
  { id: 'classic', name: 'Classic (soft)' },
  { id: 'none', name: 'No sound' },
];

export const SOUND_IDS = SOUND_CHOICES.map((sound) => sound.id);

function env(ctx, out, t, { attack = 0.004, peak = 0.8, decay = 0.5, hold = 0 }) {
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(peak, t + attack);
  if (hold > 0) amp.gain.setValueAtTime(peak, t + attack + hold);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + decay);
  amp.connect(out);
  return { amp, end: t + attack + hold + decay + 0.05 };
}

function osc(ctx, dest, t, end, { type = 'sine', freq, detune = 0 }) {
  const node = ctx.createOscillator();
  node.type = type;
  node.frequency.setValueAtTime(freq, t);
  node.detune.setValueAtTime(detune, t);
  node.connect(dest);
  node.start(t);
  node.stop(end);
  return node;
}

let noiseCache = null;
function noiseBuffer(ctx) {
  if (noiseCache && noiseCache.sampleRate === ctx.sampleRate) return noiseCache;
  const length = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  noiseCache = buffer;
  return buffer;
}

function noise(ctx, dest, t, end) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  src.connect(dest);
  src.start(t);
  src.stop(end);
  return src;
}

/** One strike of a ring bell: inharmonic partials, long ring. */
function bellStrike(ctx, out, t, base = 740, peak = 0.55) {
  const partials = [
    [1, 1, 2.4],
    [2.01, 0.55, 1.8],
    [2.76, 0.45, 1.4],
    [4.07, 0.3, 0.9],
    [5.43, 0.22, 0.6],
    [8.93, 0.12, 0.35],
  ];
  for (const [ratio, level, decay] of partials) {
    const { amp, end } = env(ctx, out, t, { attack: 0.002, peak: peak * level, decay });
    osc(ctx, amp, t, end, { freq: base * ratio });
  }
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 2500;
  const click = env(ctx, out, t, { attack: 0.001, peak: 0.35, decay: 0.03 });
  hp.connect(click.amp);
  noise(ctx, hp, t, click.end);
}

const SYNTHS = {
  bell(ctx, out, t) {
    bellStrike(ctx, out, t);
    bellStrike(ctx, out, t + 0.32);
    return 2.8;
  },
  horn(ctx, out, t) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    lp.Q.value = 0.8;
    const { amp, end } = env(ctx, out, t, { attack: 0.02, peak: 0.42, hold: 0.75, decay: 0.12 });
    lp.connect(amp);
    for (const [freq, detune] of [[349, -8], [349, 9], [440, -6], [440, 7], [523, 0]]) {
      osc(ctx, lp, t, end, { type: 'sawtooth', freq, detune });
    }
    return 1;
  },
  double(ctx, out, t) {
    for (const start of [0, 0.2]) {
      const { amp, end } = env(ctx, out, t + start, { attack: 0.003, peak: 0.5, hold: 0.11, decay: 0.03 });
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5000;
      lp.connect(amp);
      osc(ctx, lp, t + start, end, { type: 'square', freq: 1046 });
    }
    return 0.4;
  },
  whistle(ctx, out, t) {
    const { amp, end } = env(ctx, out, t, { attack: 0.015, peak: 0.55, hold: 0.62, decay: 0.08 });
    const tone = ctx.createOscillator();
    tone.type = 'sine';
    tone.frequency.setValueAtTime(2950, t);
    const trill = ctx.createOscillator();
    trill.frequency.value = 34;
    const depth = ctx.createGain();
    depth.gain.value = 170;
    trill.connect(depth);
    depth.connect(tone.frequency);
    tone.connect(amp);
    tone.start(t);
    trill.start(t);
    tone.stop(end);
    trill.stop(end);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 3000;
    bp.Q.value = 6;
    const air = ctx.createGain();
    air.gain.value = 0.5;
    bp.connect(air);
    air.connect(amp);
    noise(ctx, bp, t, end);
    return 0.75;
  },
  buzzer(ctx, out, t) {
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    const { amp, end } = env(ctx, out, t, { attack: 0.01, peak: 0.5, hold: 0.7, decay: 0.06 });
    lp.connect(amp);
    osc(ctx, lp, t, end, { type: 'sawtooth', freq: 196 });
    osc(ctx, lp, t, end, { type: 'square', freq: 98 });
    osc(ctx, lp, t, end, { type: 'sawtooth', freq: 293.7, detune: 6 });
    return 0.8;
  },
  chime(ctx, out, t) {
    [1046.5, 1318.5, 1568].forEach((freq, i) => {
      const start = t + i * 0.13;
      const { amp, end } = env(ctx, out, start, { attack: 0.004, peak: 0.42, decay: 1.1 });
      osc(ctx, amp, start, end, { freq });
      const shine = env(ctx, out, start, { attack: 0.004, peak: 0.1, decay: 0.5 });
      osc(ctx, shine.amp, start, shine.end, { freq: freq * 2 });
    });
    return 1.4;
  },
  classic(ctx, out, t) {
    const a = env(ctx, out, t, { attack: 0.01, peak: 0.3, decay: 0.11 });
    osc(ctx, a.amp, t, a.end, { freq: 880 });
    const b = env(ctx, out, t + 0.12, { attack: 0.01, peak: 0.28, decay: 0.14 });
    osc(ctx, b.amp, t + 0.12, b.end, { freq: 1318.5 });
    return 0.35;
  },
};

/** A sharp countdown click, like a metronome or a stopwatch clicker. */
export function playTick(ctx, out, { last = false, when = 0 } = {}) {
  const t = ctx.currentTime + when;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = last ? 3400 : 2600;
  bp.Q.value = 1.4;
  const snap = env(ctx, out, t, { attack: 0.0008, peak: last ? 0.95 : 0.85, decay: 0.035 });
  bp.connect(snap.amp);
  noise(ctx, bp, t, snap.end);
  const body = env(ctx, out, t, { attack: 0.0008, peak: 0.5, decay: 0.045 });
  osc(ctx, body.amp, t, body.end, { type: 'triangle', freq: last ? 2100 : 1600 });
}

/** A rising arpeggio for the end of the workout. */
export function playFinish(ctx, out, when = 0) {
  const t = ctx.currentTime + when;
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
    const start = t + i * 0.11;
    const { amp, end } = env(ctx, out, start, { attack: 0.004, peak: 0.42, decay: i === 3 ? 0.9 : 0.2 });
    osc(ctx, amp, start, end, { type: 'triangle', freq });
  });
  return 1.4;
}

export function playSound(ctx, out, id, when = 0) {
  if (id === 'none') return 0;
  const synth = SYNTHS[id] || SYNTHS.bell;
  return synth(ctx, out, ctx.currentTime + when);
}

/**
 * Builds the shared output chain.
 * Returns { input, setVolume } where input is what sounds connect to.
 */
export function createOutput(ctx, volume = 0.9) {
  const master = ctx.createGain();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.knee.value = 6;
  comp.ratio.value = 6;
  comp.attack.value = 0.002;
  comp.release.value = 0.2;
  const makeup = ctx.createGain();
  makeup.gain.value = 1.2;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.1;
  const trim = ctx.createGain();
  trim.gain.value = 0.92;
  master.connect(comp);
  comp.connect(makeup);
  makeup.connect(limiter);
  limiter.connect(trim);
  trim.connect(ctx.destination);
  function setVolume(value) {
    const v = Math.min(1, Math.max(0, Number(value)));
    master.gain.setTargetAtTime(v * v * 1.6, ctx.currentTime, 0.01);
  }
  setVolume(volume);
  return { input: master, setVolume };
}

/** Chrome counts a page as silent below this level, and freezes silent pages after 5 minutes in the background. */
export const CHROME_SILENCE_DBFS = -72.25;
export const KEEP_ALIVE_HZ = 30;
export const KEEP_ALIVE_GAIN = 0.0011; // about -62 dBFS

/**
 * A 30 Hz tone at about -62 dBFS: too low and too quiet to hear, but loud enough
 * for Chrome to count the page as playing audio, so it isn't frozen in the
 * background. (The noise bed it replaces measured about -80 dBFS, which Chrome
 * treats as silence.) It plays through Web Audio, so it never asks for the speaker.
 */
export function createKeepAlive(ctx) {
  let src = null;
  let gain = null;
  return {
    start() {
      if (src) return;
      gain = ctx.createGain();
      gain.gain.value = KEEP_ALIVE_GAIN;
      src = ctx.createOscillator();
      src.type = 'sine';
      src.frequency.value = KEEP_ALIVE_HZ;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
    },
    stop() {
      try { src?.stop(); } catch { /* already stopped */ }
      src?.disconnect();
      gain?.disconnect();
      src = null;
      gain = null;
    },
    get running() {
      return !!src;
    },
  };
}

/**
 * Chrome on Android registers an AudioContext as ambient audio and does not
 * request audio focus for it. From Android 12 the system fades any app that
 * does not hold focus, which is why a video quiets the timer.
 *
 * A looping media element longer than 5 seconds is persistent playback:
 * Chrome requests AUDIOFOCUS_GAIN and keeps that focus in the background.
 * The timer's Web Audio then stays at full volume, because the fade applies
 * to the app that lost focus. Shorter clips only duck, and Android drops
 * that kind of focus when the screen is on another app.
 *
 * `navigator.audioSession` is how Safari (and, later, Chrome) is told the
 * same thing. "playback" is exclusive and is not ducked. "ambient" is the
 * type platforms are allowed to fade, which is what this app used to ask for.
 */
export const PERSISTENT_MEDIA_AFTER_SECONDS = 5;
export const FOCUS_LOOP_SECONDS = 8;
export const AUDIO_SESSION_TYPE = 'playback';

/**
 * Uncompressed 16-bit PCM WAV of digital silence.
 * The element stays unmuted at volume 1, so Chrome still treats the loop as
 * real playback and holds audio focus. The samples are exact zeros: on this
 * phone any signal at all, even a 1-step dither, comes out of the speaker as
 * a steady hiss (same finding as the Flamenco Metronome, sound test 9).
 * An ArrayBuffer starts zero-filled, so the sample region is left untouched.
 */
export function focusLoopWav(sampleRate = 8000) {
  const samples = sampleRate * FOCUS_LOOP_SECONDS;
  const dataBytes = samples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const write = (offset, text) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  write(8, 'WAVE');
  write(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, 'data');
  view.setUint32(40, dataBytes, true);
  return new Uint8Array(buffer);
}

/** Seconds of audio in a PCM WAV written by focusLoopWav. */
export function wavDurationSeconds(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rate = view.getUint32(24, true);
  const channels = view.getUint16(22, true);
  const bits = view.getUint16(34, true);
  const dataBytes = view.getUint32(40, true);
  return dataBytes / (rate * channels * (bits / 8));
}

function claimAudioSession(active) {
  try {
    const session = typeof navigator !== 'undefined' ? navigator.audioSession : null;
    if (!session) return;
    const next = active ? AUDIO_SESSION_TYPE : 'auto';
    if (session.type !== next) session.type = next;
  } catch {
    /* the type is unsupported, or this browser has no audio session */
  }
}

/**
 * Tell the browser this page plays alongside other apps. Where the audio
 * session API is missing (most Android Chrome today), Web Audio already
 * behaves this way because it never requests audio focus.
 */
export function mixWithOthers() {
  try {
    const session = typeof navigator !== 'undefined' ? navigator.audioSession : null;
    if (session && session.type !== 'ambient') session.type = 'ambient';
  } catch {
    /* unsupported */
  }
}

const DEFAULT_MEDIA = { title: 'Interval Timer', artist: 'Timer running', album: '' };
const RESTING_MEDIA = { title: 'Interval Timer', artist: 'Ready', album: '' };
let mediaInfo = null;
let mediaActive = false;
let mediaKey = '';
let mediaResting = false;

/**
 * What the Android media card shows (round, phase, end time, phase progress).
 * Pass null to go back to the plain "Interval Timer · Timer running".
 */
export function setMediaInfo(info) {
  mediaInfo = info || null;
  if (mediaActive) publishMediaSession(true);
  else if (mediaResting) publishMediaSession(false, true);
}

/** `resting`: nothing is running, but keep the card (shown as paused) for the next start. */
function publishMediaSession(active, resting = false) {
  mediaActive = !!active;
  mediaResting = !active && resting;
  const session = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
  if (!session) return;
  try {
    if (!active && !resting) {
      mediaKey = '';
      session.playbackState = 'none';
      session.metadata = null;
      try { session.setPositionState?.(); } catch { /* nothing to clear */ }
      return;
    }
    const info = mediaInfo || (active ? DEFAULT_MEDIA : RESTING_MEDIA);
    const key = `${info.title}\n${info.artist}\n${info.album}`;
    if (typeof MediaMetadata === 'function' && (key !== mediaKey || !session.metadata)) {
      session.metadata = new MediaMetadata({ title: info.title, artist: info.artist || '', album: info.album || '' });
      mediaKey = key;
    }
    session.playbackState = active ? 'playing' : 'paused';
    try {
      if (active && info.position && info.position.duration > 0) session.setPositionState?.(info.position);
      else session.setPositionState?.();
    } catch {
      /* this browser has no position state */
    }
  } catch {
    /* ignore */
  }
}

/**
 * Keeps the timer's media card up, which is what lets Android run the page and
 * play its sound while another app is in front. (Android 17 mutes, and older
 * versions freeze, an app in the background that has no foreground service, and
 * Chrome only runs one while a page has an active media card.)
 *
 * Two modes:
 * - share: ask for the speaker ONCE, from the tap that starts the first timer,
 *   and never again. When Instagram or a video then takes the speaker, Chrome
 *   pauses our silent clip but keeps the card, because the page still declares
 *   playbackState "playing". The cues are Web Audio, which plays alongside.
 *   Asking again (at a cue, on a retry, on coming back) is what pauses videos.
 * - exclusive (share: false): hold the speaker, and take it back if it's lost.
 *
 * Safe to construct where there is no <audio> element (tests, embedders).
 */
export function createFocusHold({ onPlaying } = {}) {
  let wanted = false;
  let share = false;
  let claimed = false; // the media card exists; in share mode nothing more is ever asked for
  let started = false;
  let el = null;
  let url = null;
  let retryTimer = null;
  let arming = false;
  let onVisibility = null;
  let onSession = null;

  function hidden() {
    return typeof document !== 'undefined' && document.visibilityState === 'hidden';
  }

  /** In share mode the speaker may be asked for once, and only while the timer is on screen. */
  function mayPlay() {
    return wanted && (!share || (!claimed && !hidden()));
  }

  /** The card was swiped away while nothing ran: the next start has to make a new one. */
  function watchSwipe(on) {
    try {
      navigator.mediaSession?.setActionHandler?.('stop', on ? () => {
        if (!wanted) claimed = false;
      } : null);
    } catch {
      /* this browser has no stop action */
    }
  }

  function clearRetry() {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function scheduleRetry(delay) {
    if (!wanted || retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      play();
    }, delay);
  }

  function element() {
    if (el) return el;
    if (typeof Audio === 'undefined') return null;
    const bytes = focusLoopWav();
    const blob = new Blob([bytes], { type: 'audio/wav' });
    url = URL.createObjectURL(blob);
    el = new Audio();
    el.loop = true;
    el.preload = 'auto';
    el.volume = 1;
    el.muted = false;
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    el.src = url;
    el.addEventListener('playing', () => {
      started = true;
      claimed = true;
      arming = false;
      clearRetry();
      publishMediaSession(true);
      onPlaying?.();
    });
    el.addEventListener('pause', () => {
      if (share) {
        // Another app took the speaker. Leave it alone, and keep our card up.
        if (wanted) publishMediaSession(true);
        return;
      }
      // The system took focus (a video, a call). Take it back while a timer
      // is still supposed to be heard. stop() clears `started` first so this
      // does not fight our own pause.
      if (wanted && started) scheduleRetry(1500);
    });
    el.addEventListener('ended', () => {
      if (wanted) scheduleRetry(300);
    });
    try {
      const session = navigator.mediaSession;
      session?.setActionHandler?.('pause', () => {
        // The notification's pause button would drop audio focus and the
        // phone would fade the cues. Keep the timer heard while it is running.
        if (!wanted) return;
        play();
        publishMediaSession(true);
      });
      session?.setActionHandler?.('play', () => {
        if (!wanted) return;
        play();
        publishMediaSession(true);
      });
    } catch {
      /* this browser has no media session actions */
    }
    return el;
  }

  function startPlayback() {
    if (!mayPlay()) return;
    const node = element();
    if (!node) return;
    if (!node.paused && !node.ended && node.currentTime > 0) return;
    let pending;
    try {
      pending = node.play();
    } catch {
      scheduleRetry(1500);
      return;
    }
    pending?.catch?.((err) => {
      if (!wanted) return;
      // Autoplay blocked until the next tap. unlock() calls kick().
      if (err && err.name === 'NotAllowedError') return;
      scheduleRetry(1500);
    });
  }

  function play() {
    if (!mayPlay()) return;
    if (!share) claimAudioSession(true);
    const node = element();
    if (!node) return;
    const known = Number.isFinite(node.duration) && node.duration > PERSISTENT_MEDIA_AFTER_SECONDS;
    if (node.readyState >= 1 && known) {
      startPlayback();
      return;
    }
    if (arming) return;
    arming = true;
    const go = () => {
      arming = false;
      node.removeEventListener('loadedmetadata', go);
      if (wanted) startPlayback();
    };
    node.addEventListener('loadedmetadata', go);
    // If the length never arrives, play anyway. Unknown length is also
    // persistent focus in Chrome, so the cues still are not the ducked party.
    setTimeout(go, 400);
  }

  function stop() {
    clearRetry();
    started = false;
    arming = false;
    try { el?.pause(); } catch { /* already stopped */ }
    if (share && claimed) {
      publishMediaSession(false, true);
      watchSwipe(true);
      return;
    }
    claimed = false;
    publishMediaSession(false);
    if (!share) claimAudioSession(false);
  }

  function listen() {
    if (typeof document === 'undefined' || onVisibility) return;
    onVisibility = () => {
      if (wanted) play();
    };
    document.addEventListener('visibilitychange', onVisibility);
    try {
      const session = navigator.audioSession;
      if (session?.addEventListener) {
        onSession = () => {
          if (wanted) play();
        };
        session.addEventListener('statechange', onSession);
      }
    } catch {
      /* ignore */
    }
  }

  function unlisten() {
    if (onVisibility && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
    onVisibility = null;
    try {
      if (onSession && navigator.audioSession?.removeEventListener) {
        navigator.audioSession.removeEventListener('statechange', onSession);
      }
    } catch {
      /* ignore */
    }
    onSession = null;
  }

  return {
    setWanted(on, { share: nextShare = false } = {}) {
      const next = !!on;
      share = !!nextShare;
      if (next) listen();
      if (next === wanted) {
        if (next) play();
        return;
      }
      wanted = next;
      if (!wanted) {
        stop();
        return;
      }
      watchSwipe(false);
      // The card from an earlier start is still there: declaring "playing" revives
      // it without asking for the speaker again.
      if (share && claimed) publishMediaSession(true);
      play();
    },
    /** Call from a tap so a previously blocked play() can start. */
    kick() {
      if (wanted) play();
    },
    close() {
      wanted = false;
      claimed = false;
      stop();
      unlisten();
      try {
        el?.removeAttribute('src');
        el?.load?.();
      } catch {
        /* ignore */
      }
      if (url) URL.revokeObjectURL(url);
      url = null;
      el = null;
    },
    get wanted() {
      return wanted;
    },
    get claimed() {
      return claimed;
    },
  };
}
