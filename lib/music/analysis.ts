import { detectChord } from "./chords";
import { pitchClass, pitchClassName } from "./pitch";
import {
  clampBpm,
  clampLength,
  MAX_BPM,
  MIN_BPM,
  sortNotes,
  stepDurationMs,
  type PatternNote,
  type Resolution,
} from "./sequencer";

/** A pitch captured from live audio: quantized midi, exact fractional midi, and raw estimate. */
export interface DetectedPitch {
  midi: number;
  exactMidi?: number;
  freq: number;
  clarity: number;
}

/** One note tracked from the microphone, times relative to listening start. */
export interface PerformedNote {
  midi: number;
  startMs: number;
  endMs: number;
}

export interface KeyResult {
  tonic: number;
  mode: "major" | "minor";
  name: string;
  confidence: number;
}

export interface PerformanceSummary {
  key: string;
  cadence: string;
  meter: string;
  pulse: string;
  bpm: number;
  noteCount: number;
}

const MIN_HZ = 55;
const MAX_HZ = 2000;

/**
 * Monophonic pitch detection by normalized autocorrelation.
 *
 * The waveform is decimated to roughly 12 kHz so the lag search stays cheap
 * enough to run ten times a second on a phone. The first strong peak is the
 * fundamental — later peaks are its octaves. Returns null for silence or
 * noise that never settles into a pitch.
 */
export function detectPitchFromWaveform(
  samples: Float32Array,
  sampleRate: number,
): DetectedPitch | null {
  if (!samples.length || !Number.isFinite(sampleRate) || !(sampleRate > 0)) return null;

  let mean = 0;
  let finiteCount = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i];
    if (Number.isFinite(s)) {
      mean += s;
      finiteCount += 1;
    }
  }
  if (finiteCount < 16) return null;
  mean /= finiteCount;

  let power = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const raw = samples[i];
    const v = (Number.isFinite(raw) ? raw : mean) - mean;
    power += v * v;
  }
  const rms = Math.sqrt(power / samples.length);
  if (!(rms > 0.001)) return null;

  const factor = Math.max(1, Math.floor(sampleRate / 12000));
  const sr = sampleRate / factor;
  const size = Math.floor(samples.length / factor);
  if (size < 16) return null;
  const w = new Float32Array(size);
  for (let i = 0; i < size; i += 1) {
    let acc = 0;
    let count = 0;
    for (let k = 0; k < factor && i * factor + k < samples.length; k += 1) {
      const sample = samples[i * factor + k];
      acc += Number.isFinite(sample) ? sample : mean;
      count += 1;
    }
    w[i] = count > 0 ? acc / count - mean : 0;
  }

  const prefix = new Float64Array(size + 1);
  for (let i = 0; i < size; i += 1) prefix[i + 1] = prefix[i] + w[i] * w[i];

  const minLag = Math.max(2, Math.floor(sr / MAX_HZ));
  const maxLag = Math.min(size - 2, Math.ceil(sr / MIN_HZ));
  if (maxLag <= minLag) return null;

  const corr = new Float64Array(maxLag + 2);
  for (let lag = 1; lag <= maxLag + 1 && lag < size; lag += 1) {
    let cross = 0;
    const stop = size - lag;
    for (let i = 0; i < stop; i += 1) cross += w[i] * w[i + lag];
    const e1 = prefix[stop];
    const e2 = prefix[size] - prefix[lag];
    const norm = Math.sqrt(Math.max(1e-12, e1 * e2));
    corr[lag] = cross / norm;
  }

  // McLeod Pitch Method zero-crossing guard: walk past the initial zero-lag
  // positive lobe before searching for peaks so sub-period ripples never alias
  // as false high-frequency harmonics.
  let searchStart = minLag;
  while (searchStart < maxLag && corr[searchStart] > 0 && corr[searchStart] >= corr[searchStart + 1]) {
    searchStart += 1;
  }
  while (searchStart < maxLag && corr[searchStart] <= 0) {
    searchStart += 1;
  }
  if (searchStart >= maxLag) searchStart = minLag;

  let bestLag = searchStart;
  let bestCorr = -1;
  for (let lag = searchStart; lag <= maxLag; lag += 1) {
    if (corr[lag] > bestCorr) {
      bestCorr = corr[lag];
      bestLag = lag;
    }
  }

  if (!(bestCorr > 0.28)) return null;

  // First local maximum reaching >= 88% of global maximum is the true fundamental
  let chosen = bestLag;
  for (let lag = Math.max(minLag + 1, searchStart); lag < maxLag; lag += 1) {
    const c = corr[lag];
    if (
      c >= bestCorr * 0.88 &&
      c >= corr[lag - 1] &&
      c >= corr[lag + 1]
    ) {
      chosen = lag;
      break;
    }
  }

  // Parabolic refinement around the peak for sub-sample frequency precision
  const a = corr[chosen - 1] ?? corr[chosen];
  const b = corr[chosen];
  const c = corr[chosen + 1] ?? corr[chosen];
  const denom = a - 2 * b + c;
  const shift = Math.abs(denom) > 1e-9 ? (0.5 * (a - c)) / denom : 0;
  const refinedLag = Math.max(minLag, Math.min(maxLag, chosen + Math.max(-1, Math.min(1, shift))));
  const freq = sr / refinedLag;
  if (!(freq >= MIN_HZ && freq <= MAX_HZ)) return null;

  const exactMidi = 69 + 12 * Math.log2(freq / 440);
  const midi = Math.round(exactMidi);
  if (midi < 24 || midi > 108) return null;
  return { midi, exactMidi, freq, clarity: Math.min(1, Math.max(0, bestCorr)) };
}

/**
 * Human-friendly curved pitch stabilizer for real singing and acoustic instruments.
 * Combines:
 * 1. Median-of-3 outlier rejection (swallows 1-frame harmonic octave-flip glitches)
 * 2. Exponential curved smoothing weighted by pitch clarity
 * 3. Vibrato-tolerant hysteresis dead-band (±0.62 semitones around the locked MIDI note)
 *    so natural vocal vibrato (±25–45 cents) stays rock-steady instead of fluttering.
 */
export function smoothHumanPitch(
  recentExactMidis: number[],
  incomingExactMidi: number,
  clarity: number,
  lockedMidi: number | null,
): { smoothedExact: number; midi: number; nextHistory: number[] } | null {
  if (!Number.isFinite(incomingExactMidi)) return null;
  const clamped = Math.min(108, Math.max(24, incomingExactMidi));
  const safeClarity = Number.isFinite(clarity) ? Math.min(1, Math.max(0, clarity)) : 0.5;

  const history = [...recentExactMidis.filter((v) => Number.isFinite(v)).slice(-2), clamped];
  // Median-of-3 rejects single-frame octave glitches while preserving melodic motion
  const sorted = [...history].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];

  // Smooth curved blend: higher clarity tracks faster, breathy frames bend gently
  const prev = history.length >= 2 ? history[history.length - 2] : median;
  const alpha = 0.28 + safeClarity * 0.44;
  const smoothedExact = prev + (median - prev) * alpha;

  // Hysteresis dead-band around the currently locked pitch to absorb natural vibrato
  let midi = Math.round(smoothedExact);
  if (lockedMidi !== null && Number.isFinite(lockedMidi)) {
    const dist = Math.abs(smoothedExact - lockedMidi);
    if (dist < 0.62) {
      midi = Math.round(lockedMidi);
    }
  }
  midi = Math.min(108, Math.max(24, midi));
  return { smoothedExact, midi, nextHistory: history };
}

/**
 * Estimate a tempo from onset timestamps (milliseconds).
 *
 * Each inter-onset interval votes for the beat periods it could divide into;
 * shorter divisions are trusted less, so a stream of regular taps lands on
 * the tapped pulse while sparse notes still reach a sensible tempo.
 */
export function estimateBpm(onsetTimes: number[]): number | null {
  const onsets = onsetTimes.filter((t) => Number.isFinite(t)).sort((a, b) => a - b);
  if (onsets.length < 2) return null;

  const intervals: number[] = [];
  for (let i = 1; i < onsets.length; i += 1) {
    const dt = onsets[i] - onsets[i - 1];
    if (dt >= 140 && dt <= 3000) intervals.push(dt);
  }
  if (intervals.length === 0) return null;

  const scores = new Map<number, number>();
  const vote = (bpm: number, weight: number): void => {
    if (bpm < MIN_BPM || bpm > MAX_BPM) return;
    const key = Math.round(bpm);
    scores.set(key, (scores.get(key) ?? 0) + weight);
  };

  for (const dt of intervals) {
    for (let div = 1; div <= 4; div += 1) {
      const candidate = 60000 / (dt / div);
      if (candidate >= MIN_BPM && candidate <= MAX_BPM) {
        vote(candidate, 1 / (div * div));
      }
    }
  }
  if (scores.size === 0) return null;

  let best = 0;
  let bestScore = -1;
  for (const [bpm, score] of scores) {
    const smoothed = score + (scores.get(bpm - 1) ?? 0) * 0.5 + (scores.get(bpm + 1) ?? 0) * 0.5;
    if (smoothed > bestScore) {
      bestScore = smoothed;
      best = bpm;
    }
  }

  let weighted = 0;
  let total = 0;
  for (let bpm = best - 2; bpm <= best + 2; bpm += 1) {
    const score = scores.get(bpm);
    if (score) {
      weighted += bpm * score;
      total += score;
    }
  }
  return clampBpm(total > 0 ? Math.round(weighted / total) : best);
}

const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function correlation(a: number[], b: number[]): number {
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < a.length; i += 1) {
    meanA += a[i];
    meanB += b[i];
  }
  meanA /= a.length;
  meanB /= b.length;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i] - meanA;
    const y = b[i] - meanB;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  const denom = Math.sqrt(da * db);
  return denom > 1e-9 ? num / denom : 0;
}

/** Krumhansl-Schmuckler key finding over weight-by-duration pitch classes. */
export function detectKey(midis: number[]): KeyResult | null {
  const histogram = new Array<number>(12).fill(0);
  for (const midi of midis) {
    if (Number.isFinite(midi)) histogram[pitchClass(midi)] += 1;
  }
  if (histogram.every((v) => v === 0)) return null;

  let best: KeyResult | null = null;
  for (let tonic = 0; tonic < 12; tonic += 1) {
    for (const mode of ["major", "minor"] as const) {
      const profile = mode === "major" ? MAJOR_PROFILE : MINOR_PROFILE;
      const rotated = Array.from({ length: 12 }, (_, i) => profile[(i - tonic + 12) % 12]);
      const score = correlation(histogram, rotated);
      if (!best || score > best.confidence) {
        best = {
          tonic,
          mode,
          name: `${pitchClassName(tonic)} ${mode}`,
          confidence: score,
        };
      }
    }
  }
  return best;
}

const dedupe = (notes: PatternNote[]): PatternNote[] => {
  const map = new Map<string, PatternNote>();
  for (const note of notes) {
    const key = `${note.pitch}:${note.step}`;
    const previous = map.get(key);
    if (!previous) {
      map.set(key, { ...note });
    } else if (note.length > previous.length) {
      map.set(key, { ...previous, ...note });
    }
  }
  return sortNotes([...map.values()]);
};

/** Wrap any step index cleanly around the loop length. */
export function wrapStep(step: number, steps: number): number {
  const safeSteps = Math.max(1, Math.round(steps));
  if (!Number.isFinite(step)) return 0;
  return ((Math.round(step) % safeSteps) + safeSteps) % safeSteps;
}

/**
 * Split a step-space span across the Measure 4 → Measure 1 loop seam so notes
 * sustained across the end of the loop wrap cleanly to step 0 instead of
 * clipping off at `steps`. Capped to one full loop (`safeSteps`) so a multi-bar
 * drone fills the loop without overlapping itself.
 */
export function splitLoopSpan(
  pitch: number,
  rawStep: number,
  rawLength: number,
  steps: number,
): PatternNote[] {
  const safeSteps = Number.isFinite(steps) ? Math.max(1, Math.round(steps)) : 1;
  const safePitch = Number.isFinite(pitch) ? Math.min(127, Math.max(0, Math.round(pitch))) : 60;
  const step = wrapStep(rawStep, safeSteps);
  const totalLen = Number.isFinite(rawLength)
    ? Math.min(safeSteps, Math.max(1, Math.round(rawLength)))
    : 1;

  const firstRoom = safeSteps - step;
  if (totalLen <= firstRoom) {
    return [{ pitch: safePitch, step, length: totalLen }];
  }

  const tail: PatternNote = { pitch: safePitch, step, length: firstRoom };
  const headLen = Math.min(step, totalLen - firstRoom);
  if (headLen <= 0) return [tail];
  return sortNotes([tail, { pitch: safePitch, step: 0, length: headLen }]);
}

/**
 * Map a single in-flight or completed microphone note onto its primary onset cell.
 */
export function liveNoteSpan(
  note: PerformedNote,
  bpm: number,
  resolution: Resolution,
  steps: number,
  startStep = 0,
): PatternNote {
  const stepMs = stepDurationMs(bpm, resolution);
  const safeSteps = Number.isFinite(steps) ? Math.max(1, Math.round(steps)) : 1;
  const safePitch = Number.isFinite(note.midi) ? Math.min(127, Math.max(0, Math.round(note.midi))) : 60;
  const safeStartMs = Number.isFinite(note.startMs) ? note.startMs : 0;
  const safeEndMs = Number.isFinite(note.endMs) ? note.endMs : safeStartMs;
  const safeStartStep = Number.isFinite(startStep) ? startStep : 0;
  const step = wrapStep(Math.round(safeStartStep + safeStartMs / stepMs), safeSteps);
  const duration = Math.max(0, safeEndMs - safeStartMs);
  const rawLength = Math.max(1, Math.round(duration / stepMs));
  return { pitch: safePitch, step, length: clampLength(rawLength, step, safeSteps) };
}

/**
 * Map an in-flight or completed microphone note onto 1–2 grid blocks (splitting
 * across the loop wrap boundary when a held note crosses back into Measure 1).
 */
export function liveNoteSpans(
  note: PerformedNote,
  bpm: number,
  resolution: Resolution,
  steps: number,
  startStep = 0,
): PatternNote[] {
  const stepMs = stepDurationMs(bpm, resolution);
  const safeSteps = Number.isFinite(steps) ? Math.max(1, Math.round(steps)) : 1;
  const safeStartMs = Number.isFinite(note.startMs) ? note.startMs : 0;
  const safeEndMs = Number.isFinite(note.endMs) ? note.endMs : safeStartMs;
  const safeStartStep = Number.isFinite(startStep) ? startStep : 0;
  const rawStart = Math.round(safeStartStep + safeStartMs / stepMs);
  const duration = Math.max(0, safeEndMs - safeStartMs);
  const rawLength = Math.max(1, Math.round(duration / stepMs));
  return splitLoopSpan(note.midi, rawStart, rawLength, safeSteps);
}

/** Turn microphone notes (relative ms) into quantized grid notes. */
export function quantizePerformance(
  performed: readonly PerformedNote[],
  bpm: number,
  resolution: Resolution,
  steps: number,
  startStep = 0,
): PatternNote[] {
  const out: PatternNote[] = [];

  for (const note of performed) {
    if (!Number.isFinite(note.midi) || !Number.isFinite(note.startMs) || !Number.isFinite(note.endMs)) {
      continue;
    }
    const duration = Math.max(0, note.endMs - note.startMs);
    if (duration < 35) continue;
    out.push(...liveNoteSpans(note, bpm, resolution, steps, startStep));
  }

  return dedupe(out);
}

/**
 * Overlay new notes on the existing pattern. The original grid state is kept
 * and the new pass lands on top; a cell that already holds a note keeps the
 * longer of the two so successive hummed passes accumulate.
 */
export function overlayNotes(
  base: readonly PatternNote[],
  additions: readonly PatternNote[],
): PatternNote[] {
  return dedupe([...base.map((note) => ({ ...note })), ...additions.map((note) => ({ ...note }))]);
}

/** Read the music theory out of a written pattern for the listen bento. */
export function summarizePerformance(
  notes: readonly PatternNote[],
  bpm: number,
  resolution: Resolution,
): PerformanceSummary {
  const weighted: number[] = [];
  for (const note of notes) {
    const repeats = Math.max(1, Math.min(16, Math.round(note.length)));
    for (let i = 0; i < repeats; i += 1) weighted.push(note.pitch);
  }

  const key = detectKey(weighted);
  let cadence = "—";
  if (notes.length > 0) {
    const lastStep = Math.max(...notes.map((note) => note.step));
    const lastPitches = notes.filter((note) => note.step === lastStep).map((note) => note.pitch);
    const chord = detectChord(lastPitches);
    if (!key) {
      cadence = "open";
    } else {
      const root = chord ? chord.root : pitchClass(lastPitches[0] ?? key.tonic);
      const interval = ((root - key.tonic) % 12 + 12) % 12;
      if (interval === 0) cadence = "authentic";
      else if (interval === 7) cadence = "half";
      else if (interval === 5) cadence = "plagal";
      else if (interval === 9) cadence = "deceptive";
      else cadence = "open";
    }
  }

  const pulse = resolution === 1 ? "16th" : resolution === 2 ? "32nd" : "64th";
  return {
    key: key ? key.name : "—",
    cadence,
    meter: "4/4",
    pulse,
    bpm: clampBpm(bpm),
    noteCount: notes.length,
  };
}
