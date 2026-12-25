import { pitchClass, pitchClassName } from "./pitch";

/**
 * Chord naming from a set of sounding pitches, and from a chromagram (mic).
 * Templates are ordered simple -> rich; ties break toward the bass note.
 */

export type ChordQuality =
  | "major"
  | "minor"
  | "diminished"
  | "augmented"
  | "sus2"
  | "sus4"
  | "power"
  | "sixth"
  | "minorSixth"
  | "dominant7"
  | "major7"
  | "minor7"
  | "halfDiminished7"
  | "diminished7"
  | "minorMajor7"
  | "augmented7"
  | "dominant9"
  | "major9"
  | "minor9"
  | "add9"
  | "dominant7sus4";

export interface ChordTemplate {
  quality: ChordQuality;
  /** appended to the root letter: C, Cm, Cmaj7 */
  suffix: string;
  /** spoken form: major, minor seventh */
  degree: string;
  intervals: number[];
}

export const CHORD_TEMPLATES: readonly ChordTemplate[] = [
  { quality: "major", suffix: "", degree: "major", intervals: [0, 4, 7] },
  { quality: "minor", suffix: "m", degree: "minor", intervals: [0, 3, 7] },
  { quality: "diminished", suffix: "dim", degree: "diminished", intervals: [0, 3, 6] },
  { quality: "augmented", suffix: "aug", degree: "augmented", intervals: [0, 4, 8] },
  { quality: "sus2", suffix: "sus2", degree: "suspended second", intervals: [0, 2, 7] },
  { quality: "sus4", suffix: "sus4", degree: "suspended fourth", intervals: [0, 5, 7] },
  { quality: "power", suffix: "5", degree: "power", intervals: [0, 7] },
  { quality: "sixth", suffix: "6", degree: "sixth", intervals: [0, 4, 7, 9] },
  { quality: "minorSixth", suffix: "m6", degree: "minor sixth", intervals: [0, 3, 7, 9] },
  { quality: "dominant7", suffix: "7", degree: "dominant seventh", intervals: [0, 4, 7, 10] },
  { quality: "major7", suffix: "maj7", degree: "major seventh", intervals: [0, 4, 7, 11] },
  { quality: "minor7", suffix: "m7", degree: "minor seventh", intervals: [0, 3, 7, 10] },
  {
    quality: "halfDiminished7",
    suffix: "m7b5",
    degree: "half diminished",
    intervals: [0, 3, 6, 10],
  },
  { quality: "diminished7", suffix: "dim7", degree: "diminished seventh", intervals: [0, 3, 6, 9] },
  { quality: "minorMajor7", suffix: "mMaj7", degree: "minor major seventh", intervals: [0, 3, 7, 11] },
  { quality: "augmented7", suffix: "7#5", degree: "augmented seventh", intervals: [0, 4, 8, 10] },
  { quality: "add9", suffix: "add9", degree: "added ninth", intervals: [0, 2, 4, 7] },
  { quality: "dominant9", suffix: "9", degree: "dominant ninth", intervals: [0, 2, 4, 7, 10] },
  { quality: "major9", suffix: "maj9", degree: "major ninth", intervals: [0, 2, 4, 7, 11] },
  { quality: "minor9", suffix: "m9", degree: "minor ninth", intervals: [0, 2, 3, 7, 10] },
  { quality: "dominant7sus4", suffix: "7sus4", degree: "seventh suspended fourth", intervals: [0, 5, 7, 10] },
];

export interface ChordResult {
  /** pitch class of the chord root */
  root: number;
  rootName: string;
  quality: ChordQuality;
  /** compact label: C, Am, Cmaj7, C/E */
  symbol: string;
  /** spoken label: C major, A minor over E */
  name: string;
  bass: number;
  bassName: string;
  isSlash: boolean;
  /** sorted pitch classes in the voicing */
  pitchClasses: number[];
  /** note names in the voicing, low to high where known */
  tones: string[];
  confidence: number;
  source: "notes" | "mic";
}

function uniquePitchClasses(midis: number[]): number[] {
  const seen = new Set<number>();
  for (const m of midis) {
    if (!Number.isFinite(m)) continue;
    seen.add(pitchClass(m));
  }
  return [...seen].sort((a, b) => a - b);
}

function buildResult(
  root: number,
  template: ChordTemplate,
  pcs: number[],
  bassPc: number,
  confidence: number,
  source: "notes" | "mic",
): ChordResult {
  const rootName = pitchClassName(root);
  const bassName = pitchClassName(bassPc);
  const isSlash = source === "notes" && bassPc !== root;
  const suffix = template.suffix;
  const symbol = isSlash ? `${rootName}${suffix}/${bassName}` : `${rootName}${suffix}`;
  const name = isSlash
    ? `${rootName} ${template.degree} over ${bassName}`
    : `${rootName} ${template.degree}`;

  return {
    root,
    rootName,
    quality: template.quality,
    symbol,
    name,
    bass: bassPc,
    bassName,
    isSlash,
    pitchClasses: pcs,
    tones: pcs.map((pc) => pitchClassName(pc)),
    confidence,
    source,
  };
}

interface Candidate {
  root: number;
  template: ChordTemplate;
  score: number;
  missing: number;
  extra: number;
  order: number;
}

/**
 * Name the chord formed by sounding MIDI notes.
 * Inversions read as slash chords: C major over E -> C/E.
 */
export function detectChord(midis: number[]): ChordResult | null {
  const notes = midis.filter((m) => Number.isFinite(m)).map((m) => Math.round(m));
  if (notes.length < 2) return null;

  const pcs = uniquePitchClasses(notes);
  if (pcs.length < 2) return null;

  const set = new Set(pcs);
  const bassPc = pitchClass(Math.min(...notes));

  const candidates: Candidate[] = [];
  let order = 0;
  for (let root = 0; root < 12; root += 1) {
    if (!set.has(root)) continue;
    for (const template of CHORD_TEMPLATES) {
      const templateSet = new Set(template.intervals.map((i) => pitchClass(root + i)));
      const missing = [...templateSet].filter((pc) => !set.has(pc)).length;
      const extra = pcs.filter((pc) => !templateSet.has(pc)).length;

      let score: number;
      if (missing === 0 && extra === 0) {
        score = 1;
      } else if (extra === 0) {
        // a real voicing of this chord, some tones left out
        score = 0.88 - 0.12 * missing;
      } else if (missing === 0) {
        // this chord plus colour tones on top
        score = 0.76 - 0.07 * extra;
      } else {
        // a partial overlap — only wins when nothing cleaner exists
        score = (0.5 * (templateSet.size - missing)) / templateSet.size - 0.05 * extra;
      }

      if (bassPc === root) score += 0.02;

      candidates.push({ root, template, score, missing, extra, order });
      order += 1;
    }
  }

  candidates.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 1e-9) return b.score - a.score;
    // prefer the voicing whose root is in the bass
    const aBass = a.root === bassPc ? 1 : 0;
    const bBass = b.root === bassPc ? 1 : 0;
    if (aBass !== bBass) return bBass - aBass;
    // then the simpler chord
    if (a.template.intervals.length !== b.template.intervals.length) {
      return a.template.intervals.length - b.template.intervals.length;
    }
    // then the earlier template in the list
    return a.order - b.order;
  });

  const best = candidates[0];
  if (!best || best.score < 0.55) return null;

  return buildResult(
    best.root,
    best.template,
    pcs,
    bassPc,
    Math.max(0, Math.min(1, best.score)),
    "notes",
  );
}

/**
 * Name the chord in a 12-bin chromagram (mic input).
 * Bins are pitch classes 0..11 weighted by energy.
 */
export function detectChordFromChroma(chroma: number[]): ChordResult | null {
  if (chroma.length !== 12) return null;

  const positive = chroma.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  const total = positive.reduce((sum, v) => sum + v, 0);
  if (total < 1e-4) return null;

  const norm = positive.map((v) => v / total);
  const strongest = Math.max(...norm);
  if (strongest < 0.12) return null;

  const sounding = norm.filter((v) => v > 0.03).length;
  if (sounding < 2) return null;

  interface ChromaCandidate {
    root: number;
    template: ChordTemplate;
    score: number;
    coverage: number;
    order: number;
  }

  const candidates: ChromaCandidate[] = [];
  let order = 0;
  for (let root = 0; root < 12; root += 1) {
    for (const template of CHORD_TEMPLATES) {
      const members = template.intervals.map((i) => pitchClass(root + i));
      const memberSet = new Set(members);
      let inside = 0;
      for (const pc of members) inside += norm[pc];
      const outside = 1 - inside;
      const present = members.filter((pc) => norm[pc] > 0.04).length;
      if (present < Math.min(2, members.length)) {
        order += 1;
        continue;
      }
      const coverage = inside;
      const density = present / members.length;
      const score = coverage - 0.55 * outside + 0.08 * density + (norm[root] > 0.06 ? 0.04 : 0);
      candidates.push({ root, template, score, coverage, order });
      order += 1;
    }
  }

  candidates.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 1e-9) return b.score - a.score;
    if (a.template.intervals.length !== b.template.intervals.length) {
      return a.template.intervals.length - b.template.intervals.length;
    }
    return a.order - b.order;
  });

  const best = candidates[0];
  if (!best) return null;
  if (best.coverage < 0.55 || best.score < 0.35) return null;

  const pcs = best.template.intervals.map((i) => pitchClass(best.root + i)).sort((a, b) => a - b);

  return buildResult(
    best.root,
    best.template,
    pcs,
    best.root,
    Math.max(0.3, Math.min(1, best.score + 0.15)),
    "mic",
  );
}

/** Fold a linear spectrum into 12 pitch-class bins. */
export function chromaFromSpectrum(
  magnitudes: number[],
  binHz: number[],
  minHz = 60,
  maxHz = 2200,
): number[] {
  const chroma = new Array<number>(12).fill(0);
  for (let i = 0; i < magnitudes.length; i += 1) {
    const hz = binHz[i];
    const mag = magnitudes[i];
    if (!Number.isFinite(hz) || !Number.isFinite(mag)) continue;
    if (hz < minHz || hz > maxHz) continue;
    if (mag <= 0) continue;
    const midi = 69 + 12 * Math.log2(hz / 440);
    const pc = pitchClass(Math.round(midi));
    // low notes carry more weight; high partials are mostly overtones
    const weight = mag / Math.sqrt(hz / 440);
    chroma[pc] += weight;
  }
  return chroma;
}
