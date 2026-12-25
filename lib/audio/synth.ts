/**
 * Instrument synthesis.
 *
 * One renderer feeds both backends: the web engine plays the PCM through an
 * AudioBuffer, and the native engine encodes it as a wav data URI for
 * expo-audio. Each voice uses a different physical model so they stay
 * distinguishable by ear:
 *
 *   rhodes     — FM tine struck over a tremolo sine body
 *   ethereal   — three detuned saw voices blooming through a lowpass, a pad
 *   cello      — bowed string: harmonic stack under a formant, bow noise, vibrato
 *   grandpiano — hammer-struck string pair: bright partials, inharmonic shimmer
 *   choir      — "oo" vowel formants under a slow, breathing choral pad
 *   xylophone  — wooden bar: inharmonic partials and a dry mallet click
 *   feltpiano  — felted hammer: gentle onset, dark partials, warm long decay
 *   vibraphone — tuned metal bar modes under a motor tremolo and a long bloom
 *   glasspad   — detuned stack behind a shimmering filter bloom
 *   harp       — stiff plucked string: inharmonic partial spread, long ring
 *
 * Reverb is one global stage applied to every voice, so the ten stay a
 * simple desk: pick a voice, ride the one reverb.
 */

import { midiToFreq } from "@/lib/music/pitch";

export type Instrument =
  | "rhodes"
  | "ethereal"
  | "cello"
  | "grandpiano"
  | "choir"
  | "xylophone"
  | "feltpiano"
  | "vibraphone"
  | "glasspad"
  | "harp";

export interface InstrumentInfo {
  id: Instrument;
  label: string;
  description: string;
}

export const INSTRUMENTS: readonly InstrumentInfo[] = [
  { id: "rhodes", label: "rhodes", description: "tine bell over a tremolo sine body" },
  { id: "ethereal", label: "ethereal", description: "three detuned saws blooming into a pad" },
  { id: "cello", label: "cello", description: "bowed concerto string — formant, bow noise, vibrato" },
  { id: "grandpiano", label: "grand piano", description: "hammered string pair — bright partials, long tail" },
  { id: "choir", label: "choir oo's", description: "breathing oo vowel formants under a choral pad" },
  { id: "xylophone", label: "xylophone", description: "wooden bar — inharmonic partials and a dry mallet click" },
  { id: "feltpiano", label: "felt piano", description: "soft-hammered piano under felt — gentle onset, long warm decay" },
  { id: "vibraphone", label: "vibraphone", description: "inharmonic metal bar with motor tremolo and a long bloom" },
  { id: "glasspad", label: "glass pad", description: "slow detuned stack with a shimmering filter bloom" },
  { id: "harp", label: "orchestral harp", description: "plucked string — bright inharmonic bloom, long ring" },
];

export const DEFAULT_SAMPLE_RATE = 22050;

export interface RenderOptions {
  durationSec?: number;
  sampleRate?: number;
  velocity?: number;
  /** extra attack layered over the instrument's own onset, seconds */
  attackSec?: number;
  /** echo time baked after the note, seconds (0 disables) */
  delaySec?: number;
}

export function renderInstrumentSamples(
  midi: number,
  instrument: Instrument,
  options: RenderOptions = {},
): Float32Array {
  const safeMidi = Number.isFinite(midi) ? Math.min(127, Math.max(0, Math.round(midi))) : 60;
  const rawRate = options.sampleRate ?? DEFAULT_SAMPLE_RATE;
  const sampleRate = Number.isFinite(rawRate) && rawRate >= 4000 ? Math.min(192000, Math.round(rawRate)) : DEFAULT_SAMPLE_RATE;
  const rawVel = options.velocity ?? 0.85;
  const velocity = Number.isFinite(rawVel) ? Math.min(1, Math.max(0, rawVel)) : 0.85;
  const clampDur = (fallback: number): number => {
    const d = options.durationSec;
    if (d === undefined) return fallback;
    if (!Number.isFinite(d) || d <= 0) return 0.05;
    return Math.min(12, Math.max(0.05, d));
  };

  switch (instrument) {
    case "ethereal":
      return renderEthereal(safeMidi, sampleRate, velocity, clampDur(4.2));
    case "cello":
      return renderCello(safeMidi, sampleRate, velocity, clampDur(3.6));
    case "grandpiano":
      return renderGrandPiano(safeMidi, sampleRate, velocity, clampDur(3.2));
    case "choir":
      return renderChoir(safeMidi, sampleRate, velocity, clampDur(4.4));
    case "xylophone":
      return renderXylophone(safeMidi, sampleRate, velocity, clampDur(1.6));
    case "feltpiano":
      return renderFeltPiano(safeMidi, sampleRate, velocity, clampDur(3.4));
    case "vibraphone":
      return renderVibraphone(safeMidi, sampleRate, velocity, clampDur(4));
    case "glasspad":
      return renderGlassPad(safeMidi, sampleRate, velocity, clampDur(4.6));
    case "harp":
      return renderHarp(safeMidi, sampleRate, velocity, clampDur(3.8));
    case "rhodes":
    default:
      return renderRhodes(safeMidi, sampleRate, velocity, clampDur(2.4));
  }
}

/**
 * Deterministic noise so a note always renders to the same waveform. Seeded
 * from the pitch and voice; renders stay reproducible across reloads, tests
 * and platforms.
 */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** T60 falls for higher notes, as it does on a real string. */
function stringDecay(freq: number, base: number): number {
  return Math.max(1.4, base * Math.pow(220 / Math.max(40, freq), 0.7));
}

// ── ethereal: three detuned saws blooming into a pad ───────────────────────

/**
 * A pad is a chorus of slightly different tunings: three saws a few cents
 * apart beat against each other, and the beating *is* the shimmer. The saws
 * are summed additively with a steep harmonic rolloff, then pushed through a
 * one-pole lowpass so the top stays soft — a bloom rather than a buzz.
 */
function renderEthereal(
  midi: number,
  sampleRate: number,
  velocity: number,
  durationSec: number,
): Float32Array {
  const freq = midiToFreq(midi);
  const count = Math.max(1, Math.floor(sampleRate * durationSec));
  const samples = new Float32Array(count);
  const twoPi = 2 * Math.PI;

  const voices = [
    { cents: -7, gain: 0.36 },
    { cents: 0, gain: 0.5 },
    { cents: 7, gain: 0.36 },
  ];
  const harmonics = 9;
  const nyquist = sampleRate / 2;
  const phases = voices.map(() => new Float64Array(harmonics + 1));

  const attack = Math.max(1, Math.floor(sampleRate * 0.32));
  const releaseStart = Math.floor(count * 0.55);
  const level = 0.34 * velocity + 0.1;

  // a slow breath across the whole note, and a one-pole lowpass state
  let lowpass = 0;
  const cutoff = 0.055;

  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    let voiceSum = 0;

    for (let v = 0; v < voices.length; v += 1) {
      const voice = voices[v];
      const f = freq * Math.pow(2, voice.cents / 1200);
      let sum = 0;
      for (let n = 1; n <= harmonics; n += 1) {
        const partial = f * n;
        if (partial >= nyquist) break;
        const phase = (phases[v][n] += (twoPi * partial) / sampleRate);
        // 1/n² rolloff keeps the pad dark without a filter per voice
        sum += Math.sin(phase) / (n * n);
      }
      voiceSum += sum * voice.gain;
    }

    lowpass += cutoff * (voiceSum - lowpass);

    let envelope = 1;
    if (i < attack) {
      // a cosine bloom: no click, and the pad arrives rather than starts
      envelope = 0.5 - 0.5 * Math.cos((Math.PI * i) / attack);
    }
    if (i > releaseStart) {
      envelope *= Math.max(0, 1 - (i - releaseStart) / (count - releaseStart));
    }
    const breath = 1 + 0.05 * Math.sin(twoPi * 0.23 * t);

    samples[i] = Math.max(-1, Math.min(1, Math.tanh(lowpass * level * envelope * breath)));
  }

  return samples;
}

// ── cello: bowed string under a formant ────────────────────────────────────

/**
 * A bowed string is a harmonic stack with a bow's fingerprint on it: the
 * harmonics sit under two formants (the body's chest and the bridge), the
 * bow catches for a moment before the tone settles, and vibrato arrives a
 * beat later the way a player leans into a held note. The noise burst at the
 * start is the hair crossing the string.
 */
function renderCello(
  midi: number,
  sampleRate: number,
  velocity: number,
  durationSec: number,
): Float32Array {
  const freq = midiToFreq(midi);
  const count = Math.max(1, Math.floor(sampleRate * durationSec));
  const samples = new Float32Array(count);
  const random = seededRandom(midi * 8191 + 77);
  const twoPi = 2 * Math.PI;

  const harmonics = 14;
  const nyquist = sampleRate / 2;
  const phases = new Float64Array(harmonics + 1);
  const decayT60 = stringDecay(freq, 7);

  /** the body's two resonances — chest around 320 Hz, bridge around 1.1 kHz */
  const formant = (partial: number): number =>
    1 +
    1.7 * Math.exp(-Math.pow((partial - 320) / 260, 2)) +
    0.65 * Math.exp(-Math.pow((partial - 1150) / 700, 2));

  const attack = Math.max(1, Math.floor(sampleRate * 0.085));
  const releaseStart = Math.floor(count * 0.82);
  const level = 0.5 * velocity + 0.14;
  const bowLength = Math.floor(sampleRate * 0.045);

  let bow = 0;
  let smoothed = 0;

  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;

    // vibrato arrives after the note has settled: 5.4 Hz, a quarter-tone wide
    const swell = Math.min(1, Math.max(0, (t - 0.22) / 0.5));
    const vib = 1 + 0.006 * swell * Math.sin(twoPi * 5.4 * t);

    let sum = 0;
    for (let n = 1; n <= harmonics; n += 1) {
      const partial = freq * n * vib;
      if (partial >= nyquist) break;
      phases[n] += (twoPi * partial) / sampleRate;
      const amplitude = formant(partial) / Math.pow(n, 1.15);
      sum += Math.sin(phases[n]) * amplitude;
    }

    // the bow's catch: filtered noise under the attack, gone in 45 ms
    if (i < bowLength) {
      bow = 0.6 * bow + 0.4 * (random() * 2 - 1);
      sum += bow * Math.pow(1 - i / bowLength, 2.2) * 0.5 * velocity;
    }

    // a little smoothing takes the digital edge off the saw-like stack
    smoothed += 0.42 * (sum - smoothed);

    const sustain = Math.exp(-t / decayT60);
    let envelope = 1;
    if (i < attack) envelope = i / attack;
    if (i > releaseStart) {
      envelope *= Math.max(0, 1 - (i - releaseStart) / (count - releaseStart));
    }

    samples[i] = Math.max(-1, Math.min(1, Math.tanh(smoothed * sustain * level * envelope)));
  }

  return samples;
}

// ── rhodes: FM tine over a sine body ────────────────────────────────────────

function renderRhodes(
  midi: number,
  sampleRate: number,
  velocity: number,
  durationSec: number,
): Float32Array {
  const freq = midiToFreq(midi);
  const count = Math.max(1, Math.floor(sampleRate * durationSec));
  const samples = new Float32Array(count);
  const random = seededRandom(midi * 97 + 533);
  const attack = Math.max(2, Math.floor(sampleRate * 0.004));
  const releaseStart = Math.floor(count * 0.88);
  const tineFreq = freq * 14;
  const tineFits = tineFreq < sampleRate / 2;
  const level = 0.4 * velocity + 0.16;

  const twoPi = 2 * Math.PI;

  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;

    // the tine is struck once and dies away inside ~120 ms
    const index = 2.1 * Math.exp(-13 * t);
    const phase = tineFits ? index * Math.sin(twoPi * tineFreq * t) : 0;

    // body: fundamental plus a quiet octave, both decaying slowly
    const body =
      Math.sin(twoPi * freq * t + phase) * Math.exp(-1.15 * t) +
      0.22 * Math.sin(twoPi * freq * 2 * t) * Math.exp(-2.8 * t) +
      0.09 * Math.sin(twoPi * freq * 3 * t) * Math.exp(-5 * t);

    // the shimmer a Rhodes gets from its tremolo
    const tremolo = 1 + 0.055 * Math.sin(twoPi * 4.6 * t);

    let envelope = 1;
    if (i < attack) envelope = i / attack;
    if (i > releaseStart) {
      envelope *= Math.max(0, 1 - (i - releaseStart) / (count - releaseStart));
    }

    samples[i] = Math.max(-1, Math.min(1, Math.tanh(body * tremolo * level * envelope)));
  }

  // a touch of mechanical bark on the attack
  const barkLength = Math.floor(sampleRate * 0.01);
  let barkState = 0;
  for (let i = 0; i < barkLength && i < count; i += 1) {
    const white = random() * 2 - 1;
    barkState = 0.4 * barkState + 0.6 * white;
    samples[i] += barkState * Math.pow(1 - i / barkLength, 3) * 0.07 * velocity;
  }

  for (let i = 0; i < count; i += 1) {
    samples[i] = Math.max(-1, Math.min(1, samples[i]));
  }

  return samples;
}

// ── grandpiano: hammer-struck string pair ───────────────────────────────────

function renderGrandPiano(
  midi: number,
  sampleRate: number,
  velocity: number,
  durationSec: number,
): Float32Array {
  const freq = midiToFreq(midi);
  const count = Math.max(1, Math.floor(sampleRate * durationSec));
  const samples = new Float32Array(count);
  const random = seededRandom(midi * 613 + 211);
  const twoPi = 2 * Math.PI;

  const harmonics = 10;
  const nyquist = sampleRate / 2;
  const phases = [new Float64Array(harmonics + 1), new Float64Array(harmonics + 1)];
  const detune = [0.997, 1.003];
  const attack = Math.max(2, Math.floor(sampleRate * 0.003));
  const releaseStart = Math.floor(count * 0.88);
  const level = 0.42 * velocity + 0.14;
  const decayBase = stringDecay(freq, 4.2);

  let hammer = 0;
  const hammerLength = Math.floor(sampleRate * 0.008);
  let smoothed = 0;

  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    let sum = 0;

    for (let s = 0; s < 2; s += 1) {
      const f = freq * detune[s];
      for (let n = 1; n <= harmonics; n += 1) {
        // slight stretch of the upper partials: a real string is not ideal
        const partial = f * n * (1 + 0.0004 * n * n);
        if (partial >= nyquist) break;
        phases[s][n] += (twoPi * partial) / sampleRate;
        const decay = Math.exp((-t * (0.55 + n * 0.28)) / decayBase);
        sum += (Math.sin(phases[s][n]) * decay) / Math.pow(n, 1.25);
      }
    }

    if (i < hammerLength) {
      hammer = 0.35 * hammer + 0.65 * (random() * 2 - 1);
      sum += hammer * Math.pow(1 - i / hammerLength, 2.4) * 0.34 * velocity;
    }

    smoothed += 0.5 * (sum - smoothed);
    let envelope = 1;
    if (i < attack) envelope = i / attack;
    if (i > releaseStart) {
      envelope *= Math.max(0, 1 - (i - releaseStart) / (count - releaseStart));
    }

    samples[i] = Math.max(-1, Math.min(1, Math.tanh(smoothed * level * envelope)));
  }

  return samples;
}

// ── choir: breathing "oo" vowel formants ────────────────────────────────────

function renderChoir(
  midi: number,
  sampleRate: number,
  velocity: number,
  durationSec: number,
): Float32Array {
  const freq = midiToFreq(midi);
  const count = Math.max(1, Math.floor(sampleRate * durationSec));
  const samples = new Float32Array(count);
  const random = seededRandom(midi * 977 + 41);
  const twoPi = 2 * Math.PI;

  const harmonics = 12;
  const nyquist = sampleRate / 2;
  const voices = [
    { cents: -9, gain: 0.32 },
    { cents: -3, gain: 0.42 },
    { cents: 3, gain: 0.42 },
    { cents: 9, gain: 0.32 },
  ];
  const phases = voices.map(() => new Float64Array(harmonics + 1));
  const attack = Math.max(1, Math.floor(sampleRate * 0.22));
  const releaseStart = Math.floor(count * 0.78);
  const level = 0.32 * velocity + 0.1;

  /** "oo": low chest formant, soft middle, faint air above */
  const formant = (partial: number): number =>
    1 +
    2.1 * Math.exp(-Math.pow((partial - 350) / 190, 2)) +
    0.9 * Math.exp(-Math.pow((partial - 760) / 320, 2)) +
    0.25 * Math.exp(-Math.pow((partial - 2400) / 620, 2));

  let lowpass = 0;
  let breathState = 0;

  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    const vib = 1 + 0.005 * Math.sin(twoPi * 4.8 * t);
    let voiceSum = 0;

    for (let v = 0; v < voices.length; v += 1) {
      const f = freq * Math.pow(2, voices[v].cents / 1200) * vib;
      let sum = 0;
      for (let n = 1; n <= harmonics; n += 1) {
        const partial = f * n;
        if (partial >= nyquist) break;
        phases[v][n] += (twoPi * partial) / sampleRate;
        sum += (Math.sin(phases[v][n]) * formant(partial)) / Math.pow(n, 1.15);
      }
      voiceSum += sum * voices[v].gain;
    }

    // a whisper of breath so the vowel stays human
    breathState = 0.85 * breathState + 0.15 * (random() * 2 - 1);
    voiceSum += breathState * 0.035;

    lowpass += 0.12 * (voiceSum - lowpass);
    const breath = 1 + 0.06 * Math.sin(twoPi * 0.19 * t);

    let envelope = 1;
    if (i < attack) envelope = 0.5 - 0.5 * Math.cos((Math.PI * i) / attack);
    if (i > releaseStart) {
      envelope *= Math.max(0, 1 - (i - releaseStart) / (count - releaseStart));
    }

    samples[i] = Math.max(-1, Math.min(1, Math.tanh(lowpass * level * envelope * breath)));
  }

  return samples;
}

// ── xylophone: struck wooden bar ────────────────────────────────────────────

function renderXylophone(
  midi: number,
  sampleRate: number,
  velocity: number,
  durationSec: number,
): Float32Array {
  const freq = midiToFreq(midi);
  const count = Math.max(1, Math.floor(sampleRate * durationSec));
  const samples = new Float32Array(count);
  const random = seededRandom(midi * 331 + 97);
  const twoPi = 2 * Math.PI;

  /** a free-free bar: strong fundamental and inharmonic overtones */
  const partials = [
    { ratio: 1, gain: 1, decay: 7.5 },
    { ratio: 3.01, gain: 0.42, decay: 12 },
    { ratio: 6.2, gain: 0.18, decay: 20 },
    { ratio: 9.6, gain: 0.08, decay: 30 },
  ];
  const attack = Math.max(1, Math.floor(sampleRate * 0.0015));
  const level = 0.46 * velocity + 0.14;
  const clickLength = Math.floor(sampleRate * 0.004);
  let clickState = 0;

  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    let sum = 0;
    for (const p of partials) {
      const partial = freq * p.ratio;
      if (partial >= sampleRate / 2) continue;
      sum += Math.sin(twoPi * partial * t) * p.gain * Math.exp(-t * p.decay);
    }

    if (i < clickLength) {
      clickState = 0.25 * clickState + 0.75 * (random() * 2 - 1);
      sum += clickState * Math.pow(1 - i / clickLength, 2) * 0.4 * velocity;
    }

    const envelope = i < attack ? i / attack : 1;
    samples[i] = Math.max(-1, Math.min(1, Math.tanh(sum * level * envelope)));
  }

  return samples;
}

// ── felt piano: soft-hammered string under felt ────────────────────────────

/**
 * A felted hammer barely gets the string moving: the onset is a slow puff of
 * cloth rather than a click, the top partials are almost absent, and what
 * remains rings warm and dark. Every partial carries its own decay, so the
 * overtones burn off first and the note narrows toward its fundamental as it
 * dies — the way a felted piano darkens while it rings.
 */
function renderFeltPiano(
  midi: number,
  sampleRate: number,
  velocity: number,
  durationSec: number,
): Float32Array {
  const freq = midiToFreq(midi);
  const count = Math.max(1, Math.floor(sampleRate * durationSec));
  const samples = new Float32Array(count);
  const random = seededRandom(midi * 1493 + 313);
  const twoPi = 2 * Math.PI;

  const harmonics = 9;
  const nyquist = sampleRate / 2;
  const phases = new Float64Array(harmonics + 1);
  // felt swallows the top: amplitudes fall off far faster than a bare string
  const amplitude = [1, 0.5, 0.24, 0.11, 0.05, 0.022, 0.01, 0.005, 0.002];
  const decayBase = stringDecay(freq, 5.6);
  const attack = Math.max(2, Math.floor(sampleRate * 0.012));
  const releaseStart = Math.floor(count * 0.86);
  const level = 0.4 * velocity + 0.12;
  const feltLength = Math.floor(sampleRate * 0.028);

  let felt = 0;
  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    let sum = 0;
    for (let n = 1; n <= harmonics; n += 1) {
      // string stiffness spreads the partials a little above the harmonics
      const partial = freq * n * (1 + 0.0003 * n * n);
      if (partial >= nyquist) break;
      phases[n] += (twoPi * partial) / sampleRate;
      // the felt damps the high modes first: the timbre darkens as it rings
      const decay = Math.exp((-t * (0.4 + n * 0.55)) / decayBase);
      sum += Math.sin(phases[n]) * amplitude[n - 1] * decay;
    }

    // the cloth puff: heavily filtered noise under the onset, gone in 28 ms
    if (i < feltLength) {
      felt = 0.85 * felt + 0.15 * (random() * 2 - 1);
      sum += felt * Math.pow(1 - i / feltLength, 2) * 0.14 * velocity;
    }

    let envelope = 1;
    if (i < attack) envelope = 0.5 - 0.5 * Math.cos((Math.PI * i) / attack);
    if (i > releaseStart) {
      envelope *= Math.max(0, 1 - (i - releaseStart) / (count - releaseStart));
    }
    samples[i] = sum * envelope;
  }

  scaleAndLimit(samples, level);
  return samples;
}

// ── vibraphone: tuned metal bar under a motor ──────────────────────────────

/**
 * A vibraphone bar is ground so its modes land near 1 : 4 : 10 rather than on
 * the harmonic series, and the resonator tube lengthens the fundamental's
 * ring. The motor swings a paddle across the tube mouths, so the whole note
 * pulses a few times a second — that wobble is the voice's signature. A short
 * bright mallet tick opens it.
 */
function renderVibraphone(
  midi: number,
  sampleRate: number,
  velocity: number,
  durationSec: number,
): Float32Array {
  const freq = midiToFreq(midi);
  const count = Math.max(1, Math.floor(sampleRate * durationSec));
  const samples = new Float32Array(count);
  const random = seededRandom(midi * 2711 + 617);
  const twoPi = 2 * Math.PI;

  // free-free bar modes, ground toward the vibraphone's 1 / 4 / 10 spacing;
  // each has its own ring time so the bloom opens from the fundamental up
  const partials = [
    { ratio: 1, gain: 1, decay: 0.7 },
    { ratio: 4.01, gain: 0.45, decay: 1.7 },
    { ratio: 9.86, gain: 0.14, decay: 3.4 },
    { ratio: 16.9, gain: 0.05, decay: 5.2 },
  ];
  const decayBase = stringDecay(freq, 6.4);
  const attack = Math.max(1, Math.floor(sampleRate * 0.0012));
  const releaseStart = Math.floor(count * 0.84);
  const level = 0.42 * velocity + 0.14;
  const clickLength = Math.floor(sampleRate * 0.005);

  let click = 0;
  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    let sum = 0;
    for (const p of partials) {
      const partial = freq * p.ratio;
      if (partial >= sampleRate / 2) continue;
      sum += Math.sin(twoPi * partial * t) * p.gain * Math.exp((-t * p.decay) / decayBase);
    }

    // the mallet on metal: a 5 ms bright tick, kept quiet
    if (i < clickLength) {
      click = 0.25 * click + 0.75 * (random() * 2 - 1);
      sum += click * Math.pow(1 - i / clickLength, 2.6) * 0.22 * velocity;
    }

    // the motor paddle: 4.8 Hz tremolo easing in as the bar blooms
    const motor =
      1 -
      0.34 *
        (0.5 + 0.5 * Math.sin(twoPi * 4.8 * t - Math.PI / 2)) *
        Math.min(1, t / 0.12);

    let envelope = 1;
    if (i < attack) envelope = i / attack;
    if (i > releaseStart) {
      envelope *= Math.max(0, 1 - (i - releaseStart) / (count - releaseStart));
    }
    samples[i] = sum * motor * envelope;
  }

  scaleAndLimit(samples, level);
  return samples;
}

// ── glass pad: detuned stack blooming through a filter ─────────────────────

/**
 * Four slightly detuned stacks beat against each other while a one-pole
 * lowpass opens over the first second and a quiet, glassy octave partial
 * swells in behind them — the bloom. It is a pad underneath: cosine attack,
 * a breath across the body, and a long release so the note arrives and leaves
 * rather than starting and stopping.
 */
function renderGlassPad(
  midi: number,
  sampleRate: number,
  velocity: number,
  durationSec: number,
): Float32Array {
  const freq = midiToFreq(midi);
  const count = Math.max(1, Math.floor(sampleRate * durationSec));
  const samples = new Float32Array(count);
  const random = seededRandom(midi * 617 + 89);
  const twoPi = 2 * Math.PI;

  const voices = [
    { cents: -11, gain: 0.3 },
    { cents: -4, gain: 0.44 },
    { cents: 4, gain: 0.44 },
    { cents: 11, gain: 0.3 },
  ];
  const harmonics = 7;
  const nyquist = sampleRate / 2;
  const phases = voices.map(() => new Float64Array(harmonics + 1));

  const attack = Math.max(1, Math.floor(sampleRate * 0.38));
  const releaseStart = Math.floor(count * 0.6);
  const level = 0.3 * velocity + 0.1;
  const shimmerFreq = freq * 4.02;
  const shimmerFits = shimmerFreq < nyquist;

  let lowpass = 0;
  let air = 0;
  let shimmerPhase = 0;

  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    let sum = 0;

    for (let v = 0; v < voices.length; v += 1) {
      const f = freq * Math.pow(2, voices[v].cents / 1200);
      let voiceSum = 0;
      for (let n = 1; n <= harmonics; n += 1) {
        const partial = f * n;
        if (partial >= nyquist) break;
        phases[v][n] += (twoPi * partial) / sampleRate;
        // 1/n² rolloff: the stack is dark at the bottom, open at the top
        voiceSum += Math.sin(phases[v][n]) / (n * n);
      }
      sum += voiceSum * voices[v].gain;
    }

    // a whisper of air so the glass stays lit rather than sterile
    air = 0.97 * air + 0.03 * (random() * 2 - 1);

    // the filter bloom: cutoff climbs from dark to open across the onset
    const cutoff = 0.03 + 0.075 * (1 - Math.exp(-t / 1.4));
    lowpass += cutoff * (sum + air * 0.05 - lowpass);

    // the shimmer: a quiet glassy octave that swells in, then thins away
    shimmerPhase += (twoPi * shimmerFreq) / sampleRate;
    const swell =
      Math.min(1, t / 1.1) * Math.exp(-Math.max(0, t - 1.1) * 0.55);
    const shimmer = shimmerFits ? Math.sin(shimmerPhase) * 0.11 * swell : 0;

    const breath = 1 + 0.05 * Math.sin(twoPi * 0.21 * t);
    let envelope = 1;
    if (i < attack) envelope = 0.5 - 0.5 * Math.cos((Math.PI * i) / attack);
    if (i > releaseStart) {
      envelope *= Math.max(0, 1 - (i - releaseStart) / (count - releaseStart));
    }

    samples[i] = (lowpass + shimmer) * envelope * breath;
  }

  scaleAndLimit(samples, level);
  return samples;
}

// ── harp: plucked string with stiff overtones ──────────────────────────────

/**
 * A harp string is stiff, so its partials sit above the harmonic series by a
 * B·n² spread — the bloom a plucked string has before it settles into a
 * pitch. The nail catches the string at the start (a short, bright, filtered
 * noise), the upper modes die first, and the fundamental rings on until the
 * release fade takes the note away.
 */
function renderHarp(
  midi: number,
  sampleRate: number,
  velocity: number,
  durationSec: number,
): Float32Array {
  const freq = midiToFreq(midi);
  const count = Math.max(1, Math.floor(sampleRate * durationSec));
  const samples = new Float32Array(count);
  const random = seededRandom(midi * 4093 + 127);
  const twoPi = 2 * Math.PI;

  const harmonics = 12;
  const nyquist = sampleRate / 2;
  const phases = new Float64Array(harmonics + 1);
  const decayBase = stringDecay(freq, 5.2);
  const attack = Math.max(1, Math.floor(sampleRate * 0.0025));
  const releaseStart = Math.floor(count * 0.85);
  const level = 0.42 * velocity + 0.13;
  const pluckLength = Math.floor(sampleRate * 0.007);

  // plucked a little off the end: the even modes lose a little ground
  const amplitude = (n: number): number =>
    (1 / Math.pow(n, 1.1)) * (n % 2 === 0 ? 0.82 : 1);

  let pluck = 0;
  let previous = 0;
  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    let sum = 0;
    for (let n = 1; n <= harmonics; n += 1) {
      // string stiffness pushes each mode sharper by B·n²
      const partial = freq * n * (1 + 0.00035 * n * n);
      if (partial >= nyquist) break;
      phases[n] += (twoPi * partial) / sampleRate;
      const decay = Math.exp((-t * (0.35 + n * 0.42)) / decayBase);
      sum += Math.sin(phases[n]) * amplitude(n) * decay;
    }

    // the nail catching the string: a 7 ms high-passed noise edge
    if (i < pluckLength) {
      const white = random() * 2 - 1;
      pluck = 0.15 * pluck + 0.85 * white;
      const edge = pluck - previous;
      previous = pluck;
      sum += edge * Math.pow(1 - i / pluckLength, 2.2) * 0.3 * velocity;
    }

    let envelope = 1;
    if (i < attack) envelope = i / attack;
    if (i > releaseStart) {
      envelope *= Math.max(0, 1 - (i - releaseStart) / (count - releaseStart));
    }
    samples[i] = sum * envelope;
  }

  scaleAndLimit(samples, level);
  return samples;
}

// ── shared shaping ──────────────────────────────────────────────────────────

function applyEnvelope(samples: Float32Array, attack: number, releaseRatio: number): void {
  const count = samples.length;
  const releaseStart = Math.max(attack + 1, Math.floor(count * releaseRatio));
  for (let i = 0; i < count; i += 1) {
    let envelope = 1;
    if (i < attack) envelope = i / attack;
    if (i > releaseStart) {
      envelope *= Math.max(0, 1 - (i - releaseStart) / (count - releaseStart));
    }
    samples[i] *= envelope;
  }
}

function scaleAndLimit(samples: Float32Array, level: number): void {
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = Math.max(-1, Math.min(1, Math.tanh(samples[i] * level)));
  }
}

// ── voice shaping: attack + delay ───────────────────────────────────────────

/**
 * Layer a cosine fade-in over whatever onset the instrument already has.
 * attackSec = 0 is the instrument's natural attack, untouched.
 */
export function applyAttack(
  samples: Float32Array,
  sampleRate: number,
  attackSec: number,
): Float32Array {
  if (!samples.length || !Number.isFinite(sampleRate) || sampleRate <= 0 || !Number.isFinite(attackSec)) {
    return samples;
  }
  const ramp = Math.floor(attackSec * sampleRate);
  if (!(attackSec > 0) || ramp < 2) return samples;
  const out = new Float32Array(samples);
  const stop = Math.min(ramp, Math.floor(out.length / 2));
  if (stop < 2) return samples;
  for (let i = 0; i < stop; i += 1) {
    out[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / stop);
  }
  return out;
}

/**
 * Feedback echo baked into the note: dry + mix·delayed, the line fed by
 * dry + feedback·delayed so repeats decay instead of piling up.
 */
export function applyDelay(
  samples: Float32Array,
  sampleRate: number,
  timeSec: number,
  mix = 0.3,
  feedback = 0.36,
): Float32Array {
  if (
    !samples.length ||
    !Number.isFinite(sampleRate) ||
    sampleRate <= 0 ||
    !Number.isFinite(timeSec) ||
    !Number.isFinite(mix) ||
    !(timeSec > 0) ||
    !(mix > 0)
  ) {
    return samples;
  }
  const span = Math.round(timeSec * sampleRate);
  if (span < 1) return samples;
  const safeMix = Math.min(1, Math.max(0, mix));
  const safeFeedback = Number.isFinite(feedback) ? Math.min(0.92, Math.max(0, feedback)) : 0.36;
  const line = new Float32Array(span);
  let index = 0;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const drySample = Number.isFinite(samples[i]) ? samples[i] : 0;
    const delayed = line[index];
    out[i] = Math.max(-1, Math.min(1, drySample + delayed * safeMix));
    line[index] = drySample + delayed * safeFeedback;
    index = (index + 1) % span;
  }
  return out;
}

/** Detents the knobs snap to — few enough to keep renders cacheable. */
export const ATTACK_STEPS = [0, 0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.75] as const;
export const DELAY_STEPS = [0, 0.09, 0.13, 0.18, 0.25, 0.34, 0.5, 0.75] as const;

function nearestStep(steps: readonly number[], t01: number): number {
  const clamped = Number.isNaN(t01) ? 0 : Math.min(1, Math.max(0, t01));
  const index = Math.round(clamped * (steps.length - 1));
  return steps[Math.min(steps.length - 1, Math.max(0, index))];
}

/** Knob position 0..1 → attack seconds at a detent. */
export function quantiseAttack(t01: number): number {
  return nearestStep(ATTACK_STEPS, t01);
}

/** Knob position 0..1 → delay seconds at a detent. */
export function quantiseDelay(t01: number): number {
  return nearestStep(DELAY_STEPS, t01);
}

/** Readout inside the dial cap: whole milliseconds, compact unit. */
export function attackLabel(t01: number): string {
  return `${Math.round(quantiseAttack(t01) * 1000)}ms`;
}

export function delayLabel(t01: number): string {
  return `${Math.round(quantiseDelay(t01) * 1000)}ms`;
}

// ── reverb ──────────────────────────────────────────────────────────────────

const COMB_DELAYS = [1687, 1601, 2053, 2251];
const COMB_GAIN = 0.79;
const ALLPASS_DELAYS = [347, 113];
const ALLPASS_GAIN = 0.7;

/**
 * Schroeder reverb: four parallel combs into two allpass stages.
 * Returns the wet signal only, ready to mix back against the dry note.
 */
export function schroederReverb(
  samples: Float32Array,
  sampleRate: number,
): Float32Array {
  const wet = new Float32Array(samples.length);

  for (const delay of COMB_DELAYS) {
    const line = new Float32Array(delay);
    let index = 0;
    for (let i = 0; i < samples.length; i += 1) {
      const delayed = line[index];
      line[index] = samples[i] + delayed * COMB_GAIN;
      index = (index + 1) % delay;
      wet[i] += delayed * 0.25;
    }
  }

  for (const delay of ALLPASS_DELAYS) {
    const line = new Float32Array(delay);
    let index = 0;
    for (let i = 0; i < wet.length; i += 1) {
      const delayed = line[index];
      const input = wet[i];
      line[index] = input + delayed * ALLPASS_GAIN;
      wet[i] = delayed - input * ALLPASS_GAIN;
      index = (index + 1) % delay;
    }
  }

  for (let i = 0; i < wet.length; i += 1) {
    wet[i] = Math.max(-1, Math.min(1, wet[i] * 0.9));
  }

  return wet;
}

/** Mix dry against wet. amount is 0..1. */
export function mixWet(
  dry: Float32Array,
  wet: Float32Array,
  amount: number,
): Float32Array {
  const t = Number.isFinite(amount) ? Math.min(1, Math.max(0, amount)) : 0;
  const out = new Float32Array(dry.length);
  for (let i = 0; i < dry.length; i += 1) {
    const d = Number.isFinite(dry[i]) ? dry[i] : 0;
    const w = i < wet.length && Number.isFinite(wet[i]) ? wet[i] : 0;
    out[i] = Math.max(-1, Math.min(1, d * (1 - t) + w * t));
  }
  return out;
}

/** Dry note shaped by the voice knobs, with its reverb tail mixed in. */
export function renderWithReverb(
  midi: number,
  instrument: Instrument,
  amount: number,
  options: RenderOptions = {},
): Float32Array {
  const sampleRate = options.sampleRate ?? DEFAULT_SAMPLE_RATE;
  const dry = applyDelay(
    applyAttack(renderInstrumentSamples(midi, instrument, options), sampleRate, options.attackSec ?? 0),
    sampleRate,
    options.delaySec ?? 0,
  );
  if (amount <= 0.001) return dry;
  return mixWet(dry, schroederReverb(dry, sampleRate), amount);
}

/** Levels baked into rendered buffers — the knob quantises to these. */
export const REVERB_STEPS = [0, 0.25, 0.5, 0.75, 1] as const;

export function quantiseReverb(amount: number): number {
  const t = Number.isNaN(amount) ? 0 : Math.min(1, Math.max(0, amount));
  const nearest = REVERB_STEPS.reduce((best, step) =>
    Math.abs(step - t) < Math.abs(best - t) ? step : best,
  );
  return Number(nearest.toFixed(2));
}

// ── wav encoding ────────────────────────────────────────────────────────────

const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function encodeBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64[(triplet >> 18) & 63];
    out += BASE64[(triplet >> 12) & 63];
    out += i + 1 < bytes.length ? BASE64[(triplet >> 6) & 63] : "=";
    out += i + 2 < bytes.length ? BASE64[triplet & 63] : "=";
  }
  return out;
}

/** Wrap float samples in a 16-bit PCM mono wav file. */
export function wavBytes(samples: Float32Array, sampleRate: number): Uint8Array {
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, text: string): void => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, Math.round(clamped * 32767), true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

export function wavDataUri(samples: Float32Array, sampleRate = DEFAULT_SAMPLE_RATE): string {
  return `data:audio/wav;base64,${encodeBase64(wavBytes(samples, sampleRate))}`;
}

/**
 * Metronome tick: a dry 45 ms sine transient — brighter and slightly louder
 * on the downbeat (accent), quieter on the plain beats. No reverb send, so
 * the click stays a clock rather than a note.
 */
export function renderClick(accent: boolean): Float32Array {
  const sampleRate = DEFAULT_SAMPLE_RATE;
  const count = Math.max(1, Math.round(sampleRate * 0.045));
  const out = new Float32Array(count);
  const frequency = accent ? 1760 : 1180;
  const decay = accent ? 0.012 : 0.009;
  const peak = accent ? 0.5 : 0.34;
  for (let i = 0; i < count; i += 1) {
    const t = i / sampleRate;
    const body = Math.sin(2 * Math.PI * frequency * t) * Math.exp(-t / decay);
    // 2 ms noise transient gives the tick its attack edge
    const hashed = Math.sin(i * 12.9898) * 43758.5453;
    const noise = hashed - Math.floor(hashed);
    const transient = t < 0.002 ? (noise * 2 - 1) * (1 - t / 0.002) * 0.55 : 0;
    out[i] = Math.max(-1, Math.min(1, (body + transient) * peak));
  }
  return out;
}

/** Cached data URI for a metronome click, for the expo-audio backend. */
export function clickDataUri(accent: boolean): string {
  const key = `click|${accent ? 1 : 0}`;
  const cached = dataUriCache.get(key);
  if (cached) {
    dataUriCache.delete(key);
    dataUriCache.set(key, cached);
    return cached;
  }
  const uri = wavDataUri(renderClick(accent));
  if (dataUriCache.size >= MAX_DATA_URI_CACHE) {
    const oldest = dataUriCache.keys().next().value;
    if (oldest !== undefined) dataUriCache.delete(oldest);
  }
  dataUriCache.set(key, uri);
  return uri;
}

/** Bounded LRU cache size so sweeping knobs across voices never leaks unbounded memory. */
export const MAX_DATA_URI_CACHE = 96;

/** Cached data URI for one instrument note, for the expo-audio backend. */
export function noteDataUri(
  midi: number,
  instrument: Instrument,
  reverb = 0,
  options: RenderOptions = {},
): string {
  const safeMidi = Number.isFinite(midi) ? Math.min(127, Math.max(0, Math.round(midi))) : 60;
  const rawRate = options.sampleRate ?? DEFAULT_SAMPLE_RATE;
  const sampleRate =
    Number.isFinite(rawRate) && rawRate >= 4000 ? Math.min(192000, Math.round(rawRate)) : DEFAULT_SAMPLE_RATE;
  const level = quantiseReverb(reverb);
  const atk = Number.isFinite(options.attackSec) ? Math.max(0, options.attackSec ?? 0) : 0;
  const dly = Number.isFinite(options.delaySec) ? Math.max(0, options.delaySec ?? 0) : 0;
  const key = `${safeMidi}|${instrument}|${level}|${atk}|${dly}|${sampleRate}`;
  const cached = dataUriCache.get(key);
  if (cached) {
    dataUriCache.delete(key);
    dataUriCache.set(key, cached);
    return cached;
  }
  const uri = wavDataUri(
    renderWithReverb(safeMidi, instrument, level, {
      ...options,
      sampleRate,
      attackSec: atk,
      delaySec: dly,
    }),
    sampleRate,
  );
  if (dataUriCache.size >= MAX_DATA_URI_CACHE) {
    const oldest = dataUriCache.keys().next().value;
    if (oldest !== undefined) dataUriCache.delete(oldest);
  }
  dataUriCache.set(key, uri);
  return uri;
}

export function dataUriCacheSize(): number {
  return dataUriCache.size;
}

const dataUriCache = new Map<string, string>();
