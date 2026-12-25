import { detectChord } from "./chords";
import {
  clampWindowStart,
  DEFAULT_WINDOW_START,
  midiToFreq,
  noteLabel,
  pitchClass,
  pitchClassName,
  WINDOW_COLUMNS,
} from "./pitch";
import {
  clampLength,
  clampStep,
  notesSoundingAt,
  sortNotes,
  stepsPerMeasure,
  totalSteps,
  type PatternNote,
  type Resolution,
} from "./sequencer";

export interface ChordTreeNode {
  measure: number;
  roman: string;
  symbol: string;
  role: "tonic" | "predom" | "dom" | "color";
  tensionPct: number;
}

export interface HarmonicVariation {
  id: string;
  title: string;
  subtitle: string;
  /** Warm orange-yellow variation notes (empty for index 0 = locked seed) */
  notes: PatternNote[];
  dissonancePct: number;
  chordPath: string;
  nodes: ChordTreeNode[];
}

export interface HarmonicTreeAnalysis {
  empty: boolean;
  tonic: number;
  tonicName: string;
  modeName: string;
  keyLabel: string;
  fundamentalLabel: string;
  fundamentalHz: number;
  compassSemitones: number;
  dissonance: number;
  dissonancePct: number;
  dissonanceTier: "pure consonance" | "warm resonance" | "suspended tension" | "chromatic bite";
  intervals: string[];
  cadence: string;
  treeNodes: ChordTreeNode[];
  variations: HarmonicVariation[];
}

interface ScaleMode {
  name: string;
  degrees: readonly number[];
  bias: number;
}

const MODES: readonly ScaleMode[] = [
  { name: "major", degrees: [0, 2, 4, 5, 7, 9, 11], bias: 0.04 },
  { name: "minor", degrees: [0, 2, 3, 5, 7, 8, 10], bias: 0.035 },
  { name: "dorian", degrees: [0, 2, 3, 5, 7, 9, 10], bias: 0.02 },
  { name: "mixolydian", degrees: [0, 2, 4, 5, 7, 9, 10], bias: 0.018 },
  { name: "lydian", degrees: [0, 2, 4, 6, 7, 9, 11], bias: 0.012 },
  { name: "phrygian", degrees: [0, 1, 3, 5, 7, 8, 10], bias: 0.01 },
];

/** Hindemith / Plomp-Levelt interval roughness weights indexed by semitone mod 12. */
const INTERVAL_TENSION: readonly number[] = [
  0.0,  // 0: P1 / P8
  0.92, // 1: m2
  0.52, // 2: M2
  0.26, // 3: m3
  0.22, // 4: M3
  0.18, // 5: P4
  0.88, // 6: TT (tritone)
  0.08, // 7: P5
  0.28, // 8: m6
  0.24, // 9: M6
  0.56, // 10: m7
  0.78, // 11: M7
];

const INTERVAL_NAMES: readonly string[] = [
  "P8",
  "m2",
  "M2",
  "m3",
  "M3",
  "P4",
  "TT",
  "P5",
  "m6",
  "M6",
  "m7",
  "M7",
];

const ROMAN_MAJOR = ["I", "bII", "ii", "bIII", "iii", "IV", "#IV", "V", "bVI", "vi", "bVII", "vii°"];
const ROMAN_MINOR = ["i", "bII", "ii°", "III", "iv#", "iv", "#iv°", "v", "VI", "vi", "VII", "vii°"];

function foldIntoCompass(midi: number, low: number, high: number): number {
  let p = Math.round(midi);
  while (p < low) p += 12;
  while (p > high) p -= 12;
  if (p < low) p = Math.min(high, Math.max(low, Math.round(midi)));
  return p;
}

function dedupeNotes(notes: readonly PatternNote[], steps: number): PatternNote[] {
  const map = new Map<string, PatternNote>();
  for (const raw of notes) {
    if (!Number.isFinite(raw.pitch) || !Number.isFinite(raw.step) || !Number.isFinite(raw.length)) {
      continue;
    }
    const pitch = Math.min(108, Math.max(21, Math.round(raw.pitch)));
    const step = clampStep(raw.step, steps);
    const length = clampLength(raw.length, step, steps);
    const key = `${pitch}:${step}`;
    const prev = map.get(key);
    if (!prev || length > prev.length) {
      map.set(key, { pitch, step, length });
    }
  }
  return sortNotes([...map.values()]);
}

/** Compute psychoacoustic / harmonic dissonance (0..1) and dominant interval tags. */
export function computeDissonance(
  notes: readonly PatternNote[],
  steps: number,
): { dissonance: number; intervals: string[] } {
  if (notes.length === 0) return { dissonance: 0, intervals: [] };

  const intervalWeights = new Array<number>(12).fill(0);
  let verticalSum = 0;
  let verticalWeight = 0;

  // Vertical (simultaneous) interval roughness — perceived roughness is led by
  // the sharpest critical-band clash at each sounding slice (0.55 max + 0.45 mean).
  for (let step = 0; step < steps; step += 1) {
    const active = notesSoundingAt(notes, step);
    if (active.length < 2) continue;
    let sliceSum = 0;
    let sliceCount = 0;
    let sliceMax = 0;
    for (let i = 0; i < active.length; i += 1) {
      for (let j = i + 1; j < active.length; j += 1) {
        const diff = Math.abs(active[j].pitch - active[i].pitch);
        const ic = diff % 12;
        const lowRegisterBoost = Math.min(active[i].pitch, active[j].pitch) < 52 && ic <= 4 && ic > 0 ? 1.18 : 1;
        const t = Math.min(1, INTERVAL_TENSION[ic] * lowRegisterBoost);
        sliceSum += t;
        sliceCount += 1;
        if (t > sliceMax) sliceMax = t;
        if (ic > 0) intervalWeights[ic] += 2;
      }
    }
    if (sliceCount > 0) {
      verticalSum += sliceMax * 0.55 + (sliceSum / sliceCount) * 0.45;
      verticalWeight += 1;
    }
  }

  // Horizontal (melodic / voice-leading) tension across consecutive onsets
  const ordered = sortNotes(notes);
  let horizontalSum = 0;
  let horizontalWeight = 0;
  for (let i = 1; i < ordered.length; i += 1) {
    const diff = Math.abs(ordered[i].pitch - ordered[i - 1].pitch);
    const ic = diff % 12;
    horizontalSum += INTERVAL_TENSION[ic] * 0.72;
    horizontalWeight += 1;
    if (ic > 0) intervalWeights[ic] += 1;
  }

  let dissonance = 0;
  if (verticalWeight > 0 && horizontalWeight > 0) {
    dissonance = (verticalSum / verticalWeight) * 0.68 + (horizontalSum / horizontalWeight) * 0.32;
  } else if (verticalWeight > 0) {
    dissonance = verticalSum / verticalWeight;
  } else if (horizontalWeight > 0) {
    dissonance = horizontalSum / horizontalWeight;
  }

  const ranked = intervalWeights
    .map((w, ic) => ({ ic, w }))
    .filter((item) => item.ic > 0 && item.w > 0)
    .sort((a, b) => b.w - a.w)
    .slice(0, 3)
    .map((item) => INTERVAL_NAMES[item.ic]);

  return {
    dissonance: Math.min(1, Math.max(0, dissonance)),
    intervals: ranked,
  };
}

function tierFor(pct: number): HarmonicTreeAnalysis["dissonanceTier"] {
  if (pct < 22) return "pure consonance";
  if (pct < 44) return "warm resonance";
  if (pct < 66) return "suspended tension";
  return "chromatic bite";
}

function detectTonalMode(notes: readonly PatternNote[]): {
  tonic: number;
  mode: ScaleMode;
  scalePcs: number[];
} {
  const weights = new Array<number>(12).fill(0);
  const sorted = sortNotes(notes);
  const firstPc = sorted.length > 0 ? pitchClass(sorted[0].pitch) : 0;
  const lowestMidi = sorted.length > 0 ? Math.min(...sorted.map((n) => n.pitch)) : 60;
  const bassPc = pitchClass(lowestMidi);

  for (const n of notes) {
    const pc = pitchClass(n.pitch);
    const beatBonus = n.step % 4 === 0 ? 1.35 : 1;
    weights[pc] += Math.max(1, n.length) * beatBonus;
  }
  const total = weights.reduce((s, v) => s + v, 0) || 1;

  let bestTonic = firstPc;
  let bestMode = MODES[0];
  let bestScore = -Infinity;

  for (let tonic = 0; tonic < 12; tonic += 1) {
    for (const mode of MODES) {
      const set = new Set(mode.degrees.map((d) => pitchClass(tonic + d)));
      let inScale = 0;
      for (let pc = 0; pc < 12; pc += 1) {
        if (set.has(pc)) inScale += weights[pc];
      }
      const coverage = inScale / total;
      const tonicWeight = weights[tonic] / total;
      const fifthWeight = weights[pitchClass(tonic + 7)] / total;
      const anchorBonus =
        (tonic === bassPc ? 0.08 : 0) + (tonic === firstPc ? 0.06 : 0) + mode.bias;
      const score = coverage * 0.72 + tonicWeight * 0.2 + fifthWeight * 0.08 + anchorBonus;
      if (score > bestScore) {
        bestScore = score;
        bestTonic = tonic;
        bestMode = mode;
      }
    }
  }

  return {
    tonic: bestTonic,
    mode: bestMode,
    scalePcs: bestMode.degrees.map((d) => pitchClass(bestTonic + d)),
  };
}

function romanFor(
  rootPc: number,
  quality: string | null,
  tonic: number,
  isMinorFamily: boolean,
): { roman: string; role: ChordTreeNode["role"] } {
  const rel = ((rootPc - tonic) % 12 + 12) % 12;
  const baseTable = isMinorFamily ? ROMAN_MINOR : ROMAN_MAJOR;
  let roman = baseTable[rel] ?? "I";

  if (quality) {
    const lower =
      quality === "minor" ||
      quality === "minor7" ||
      quality === "minor9" ||
      quality === "minorSixth" ||
      quality === "diminished" ||
      quality === "halfDiminished7";
    const alpha = roman.replace(/[^ivIV]/g, "");
    const prefix = roman.startsWith("b") ? "b" : roman.startsWith("#") ? "#" : "";
    const dim = quality.includes("dim") || quality === "halfDiminished7" ? "°" : "";
    const sev = quality.includes("7") || quality.includes("9") ? "7" : "";
    roman = `${prefix}${lower ? alpha.toLowerCase() : alpha.toUpperCase()}${dim}${sev}`;
  }

  let role: ChordTreeNode["role"] = "color";
  if (rel === 0 || rel === 9 || rel === 4 || rel === 3) role = "tonic";
  else if (rel === 5 || rel === 2) role = "predom";
  else if (rel === 7 || rel === 11 || rel === 10) role = "dom";

  return { roman, role };
}

function buildTreeNodes(
  notes: readonly PatternNote[],
  tonic: number,
  mode: ScaleMode,
  resolution: Resolution,
  steps: number,
): ChordTreeNode[] {
  const barLen = stepsPerMeasure(resolution);
  const isMinorFamily =
    mode.name === "minor" || mode.name === "dorian" || mode.name === "phrygian";
  const nodes: ChordTreeNode[] = [];

  for (let m = 0; m < 4; m += 1) {
    const start = m * barLen;
    const end = start + barLen;
    const slice = notes.filter((n) => n.step < end && n.step + n.length > start);
    if (slice.length === 0) continue;

    const midis = slice.map((n) => n.pitch);
    const chord = detectChord(midis);
    const rootPc = chord
      ? chord.root
      : pitchClass(slice.reduce((low, n) => (n.pitch < low.pitch ? n : low), slice[0]).pitch);
    const quality = chord ? chord.quality : isMinorFamily && rootPc === tonic ? "minor" : null;
    const symbol = chord
      ? chord.symbol
      : `${pitchClassName(rootPc)}${quality === "minor" ? "m" : ""}`;
    const { roman, role } = romanFor(rootPc, quality, tonic, isMinorFamily);
    const { dissonance } = computeDissonance(
      slice.map((n) => ({
        ...n,
        step: Math.max(0, n.step - start),
        length: Math.min(barLen, n.length),
      })),
      barLen,
    );

    nodes.push({
      measure: m + 1,
      roman,
      symbol,
      role,
      tensionPct: Math.round(dissonance * 100),
    });
  }

  return nodes;
}

function nearestScaleIndex(pc: number, scalePcs: readonly number[]): number {
  const direct = scalePcs.indexOf(pc);
  if (direct >= 0) return direct;
  let best = 0;
  let bestDist = 99;
  scalePcs.forEach((spc, idx) => {
    const raw = Math.abs(spc - pc);
    const dist = Math.min(raw, 12 - raw);
    if (dist < bestDist) {
      bestDist = dist;
      best = idx;
    }
  });
  return best;
}

function scaleStepFrom(
  midi: number,
  scaleSteps: number,
  scalePcs: readonly number[],
  low: number,
  high: number,
): number {
  const pc = pitchClass(midi);
  const idx = nearestScaleIndex(pc, scalePcs);
  const targetIdx = ((idx + scaleSteps) % scalePcs.length + scalePcs.length) % scalePcs.length;
  const targetPc = scalePcs[targetIdx];
  let semitoneDelta = ((targetPc - pc) % 12 + 12) % 12;
  if (scaleSteps < 0 && semitoneDelta > 0) semitoneDelta -= 12;
  if (scaleSteps >= 7) semitoneDelta += 12;
  return foldIntoCompass(midi + semitoneDelta, low, high);
}

function chordPathLabel(
  notes: readonly PatternNote[],
  tonic: number,
  mode: ScaleMode,
  resolution: Resolution,
  steps: number,
): string {
  const nodes = buildTreeNodes(notes, tonic, mode, resolution, steps);
  if (nodes.length === 0) return "—";
  return nodes.map((n) => `${n.roman} (${n.symbol})`).join(" → ");
}

/**
 * Deep harmonic, psychoacoustic dissonance, and chord-tree structuring over the
 * user's locked-in pattern, producing 6 swipeable variations voiced inside the
 * visible grid compass.
 */
export function analyzeHarmonicTree(
  pattern: readonly PatternNote[],
  resolution: Resolution = 1,
  windowStart: number = DEFAULT_WINDOW_START,
  /** loop length in steps — defaults to the classic four-measure loop */
  loopSteps: number = totalSteps(resolution),
): HarmonicTreeAnalysis {
  const steps = Number.isFinite(loopSteps) && loopSteps > 0 ? Math.round(loopSteps) : totalSteps(resolution);
  const safeWindow = clampWindowStart(windowStart);
  const compassLow = safeWindow;
  const compassHigh = safeWindow + WINDOW_COLUMNS - 1;

  const clean = dedupeNotes(pattern, steps);
  if (clean.length === 0) {
    return {
      empty: true,
      tonic: 0,
      tonicName: "C",
      modeName: "major",
      keyLabel: "",
      fundamentalLabel: "",
      fundamentalHz: 0,
      compassSemitones: 0,
      dissonance: 0,
      dissonancePct: 0,
      dissonanceTier: "pure consonance",
      intervals: [],
      cadence: "open",
      treeNodes: [],
      variations: [
        {
          id: "seed",
          title: "seed",
          subtitle: "",
          notes: [],
          dissonancePct: 0,
          chordPath: "",
          nodes: [],
        },
      ],
    };
  }

  const { tonic, mode, scalePcs } = detectTonalMode(clean);
  const tonicName = pitchClassName(tonic);
  const pitches = clean.map((n) => n.pitch);
  const minMidi = Math.min(...pitches);
  const maxMidi = Math.max(...pitches);
  const fundamentalHz = Number(midiToFreq(minMidi).toFixed(1));
  const { dissonance, intervals } = computeDissonance(clean, steps);
  const dissonancePct = Math.round(dissonance * 100);
  const treeNodes = buildTreeNodes(clean, tonic, mode, resolution, steps);

  let cadence = "modal";
  if (treeNodes.length > 0) {
    const last = treeNodes[treeNodes.length - 1];
    const prev = treeNodes.length > 1 ? treeNodes[treeNodes.length - 2] : null;
    if (last.role === "tonic" && prev?.role === "dom") cadence = "authentic";
    else if (last.role === "tonic" && prev?.role === "predom") cadence = "plagal";
    else if (last.role === "dom") cadence = "half";
    else if (last.role === "color" && prev?.role === "dom") cadence = "deceptive";
    else if (last.role === "tonic") cadence = "resolved";
  }

  const seedPath = treeNodes.map((n) => `${n.roman} (${n.symbol})`).join(" → ") || `${tonicName} ${mode.name}`;

  // Variation 1: Diatonic Triad Tree (adds in-key 3rd & 5th harmonic branches)
  const v1Notes = dedupeNotes(
    clean.flatMap((n, idx) => [
      n,
      {
        pitch: scaleStepFrom(n.pitch, 2, scalePcs, compassLow, compassHigh),
        step: n.step,
        length: n.length,
      },
      ...(idx % 2 === 0
        ? [
            {
              pitch: scaleStepFrom(n.pitch, 4, scalePcs, compassLow, compassHigh),
              step: n.step,
              length: n.length,
            },
          ]
        : []),
    ]),
    steps,
  );

  // Variation 2: Quartal Suspension (open 4ths / sus2-sus4 modal architecture)
  const v2Notes = dedupeNotes(
    clean.flatMap((n) => [
      {
        pitch: foldIntoCompass(n.pitch, compassLow, compassHigh),
        step: n.step,
        length: n.length,
      },
      {
        pitch: scaleStepFrom(n.pitch, 3, scalePcs, compassLow, compassHigh),
        step: n.step,
        length: n.length,
      },
      {
        pitch: scaleStepFrom(n.pitch, 1, scalePcs, compassLow, compassHigh),
        step: n.step,
        length: Math.max(1, Math.floor(n.length / 2)),
      },
    ]),
    steps,
  );

  // Variation 3: Seventh Guide-Tone Extensions (3rd + 7th lush harmonic shells)
  const v3Notes = dedupeNotes(
    clean.flatMap((n) => [
      n,
      {
        pitch: scaleStepFrom(n.pitch, 2, scalePcs, compassLow, compassHigh),
        step: n.step,
        length: n.length,
      },
      {
        pitch: scaleStepFrom(n.pitch, 6, scalePcs, compassLow, compassHigh),
        step: n.step,
        length: n.length,
      },
    ]),
    steps,
  );

  // Variation 4: Contrary Mirror + Tonic Pedal (inverts contour around modal axis)
  const axis = Math.round((minMidi + maxMidi) / 2);
  const tonicAnchor = foldIntoCompass(60 + tonic, compassLow, compassHigh);
  const barLen = stepsPerMeasure(resolution);
  const pedals: PatternNote[] = [];
  for (let m = 0; m < 4; m += 1) {
    const start = m * barLen;
    if (clean.some((n) => n.step < start + barLen && n.step + n.length > start)) {
      pedals.push({ pitch: tonicAnchor, step: start, length: Math.min(barLen, steps - start) });
    }
  }
  const v4Notes = dedupeNotes(
    [
      ...pedals,
      ...clean.map((n) => ({
        pitch: scaleStepFrom(2 * axis - n.pitch, 0, scalePcs, compassLow, compassHigh),
        step: n.step,
        length: n.length,
      })),
    ],
    steps,
  );

  // Variation 5: Tritone & Secondary-Dominant Tension (heightened dissonance spice)
  const v5Notes = dedupeNotes(
    clean.flatMap((n, idx) => {
      const spicy =
        idx % 2 === 0
          ? foldIntoCompass(n.pitch + 6, compassLow, compassHigh) // tritone
          : foldIntoCompass(n.pitch + 11, compassLow, compassHigh); // major 7th bite
      return [
        n,
        {
          pitch: spicy,
          step: n.step,
          length: Math.max(1, n.length),
        },
      ];
    }),
    steps,
  );

  // Variation 6: Arpeggiated Chord-Tree Cascade (rhythmic staggered branching)
  const stagger = Math.max(1, resolution);
  const v6Notes = dedupeNotes(
    clean.flatMap((n) => {
      const s1 = clampStep(n.step + stagger, steps);
      const s2 = clampStep(n.step + stagger * 2, steps);
      return [
        { pitch: foldIntoCompass(n.pitch, compassLow, compassHigh), step: n.step, length: Math.max(1, n.length) },
        {
          pitch: scaleStepFrom(n.pitch, 2, scalePcs, compassLow, compassHigh),
          step: s1,
          length: clampLength(Math.max(1, n.length - stagger), s1, steps),
        },
        {
          pitch: scaleStepFrom(n.pitch, 4, scalePcs, compassLow, compassHigh),
          step: s2,
          length: clampLength(Math.max(1, n.length - stagger * 2), s2, steps),
        },
      ];
    }),
    steps,
  );

  const makeVar = (
    id: string,
    title: string,
    subtitle: string,
    varNotes: PatternNote[],
  ): HarmonicVariation => {
    const d = Math.round(computeDissonance(varNotes, steps).dissonance * 100);
    const nodes = buildTreeNodes(varNotes, tonic, mode, resolution, steps);
    return {
      id,
      title,
      subtitle,
      notes: varNotes,
      dissonancePct: d,
      chordPath: chordPathLabel(varNotes, tonic, mode, resolution, steps),
      nodes,
    };
  };

  const variations: HarmonicVariation[] = [
    {
      id: "seed",
      title: "seed",
      subtitle: "",
      notes: [],
      dissonancePct,
      chordPath: seedPath,
      nodes: treeNodes,
    },
    makeVar("triad-tree", "triad", "", v1Notes),
    makeVar("quartal-sus", "quartal", "", v2Notes),
    makeVar("seventh-shells", "seventh", "", v3Notes),
    makeVar("contrary-mirror", "mirror", "", v4Notes),
    makeVar("tritone-spice", "tritone", "", v5Notes),
    makeVar("tree-cascade", "cascade", "", v6Notes),
  ];

  return {
    empty: false,
    tonic,
    tonicName,
    modeName: mode.name,
    keyLabel: `${tonicName} ${mode.name}`,
    fundamentalLabel: noteLabel(minMidi),
    fundamentalHz,
    compassSemitones: maxMidi - minMidi,
    dissonance,
    dissonancePct,
    dissonanceTier: tierFor(dissonancePct),
    intervals: intervals.length > 0 ? intervals : ["P1"],
    cadence,
    treeNodes,
    variations,
  };
}
