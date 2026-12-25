import { BASE_STEPS } from "./pitch";

/** A note block on the staff: pitch, start step, length in steps, plus optional per-note expressions. */
export interface PatternNote {
  pitch: number;
  step: number;
  length: number;
  /** per-note attack expression (0..1); undefined inherits set-wide attack */
  attack?: number;
  /** per-note delay expression (0..1); undefined inherits set-wide delay */
  delay?: number;
  /** per-note volume expression (0..1); undefined inherits set-wide volume */
  volume?: number;
}

export function copyNoteExpressions(
  source: Partial<Pick<PatternNote, "attack" | "delay" | "volume">>,
): Partial<Pick<PatternNote, "attack" | "delay" | "volume">> {
  const out: Partial<Pick<PatternNote, "attack" | "delay" | "volume">> = {};
  if (typeof source.attack === "number" && Number.isFinite(source.attack)) {
    out.attack = Math.min(1, Math.max(0, source.attack));
  }
  if (typeof source.delay === "number" && Number.isFinite(source.delay)) {
    out.delay = Math.min(1, Math.max(0, source.delay));
  }
  if (typeof source.volume === "number" && Number.isFinite(source.volume)) {
    out.volume = Math.min(1, Math.max(0, source.volume));
  }
  return out;
}

export const DEFAULT_BPM = 96;
export const MIN_BPM = 40;
export const MAX_BPM = 240;

/**
 * Timing resolution: how many steps each beat holds.
 * 1 → sixteenths, 2 → thirty-seconds, 4 → sixty-fourths.
 */
export const RESOLUTIONS = [1, 2, 4] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

/** Zoom levels for the grid: how much of the loop shows across the frame. */
export const ZOOMS = [1, 2, 4, 8] as const;
export type Zoom = (typeof ZOOMS)[number];

/** Beats in a measure and measures in the looping timeline. */
export const BEATS_PER_MEASURE = 4;
export const MEASURES_PER_LOOP = 4;

/** Columns drawn across the frame at once — a fixed physical width. */
export const VISIBLE_COLUMNS = 32;

/** Steps in one four-beat measure at a resolution. */
export function stepsPerMeasure(resolution: Resolution): number {
  return BEATS_PER_MEASURE * 4 * resolution;
}

/** Steps in a full loop: four measures of four beats each. */
export function totalSteps(resolution: Resolution): number {
  return totalStepsFor(MEASURES_PER_LOOP * BEATS_PER_MEASURE, resolution);
}

/** The loop-length selector: compositional grid sizes the player can pick. */
export const LOOP_BEATS = [4, 8, 16, 32] as const;
export type LoopBeats = (typeof LOOP_BEATS)[number];

/** Steps in a loop of `beats` beats at a resolution (4 beats = one measure). */
export function totalStepsFor(beats: number, resolution: Resolution): number {
  const safeBeats =
    Number.isFinite(beats) && beats > 0 ? Math.round(beats) : MEASURES_PER_LOOP * BEATS_PER_MEASURE;
  const measures = safeBeats / BEATS_PER_MEASURE;
  return Math.max(1, Math.round(stepsPerMeasure(resolution) * measures));
}

/** The smallest loop size that still holds `span` steps (never shrinks below `current`). */
export function fittingLoopBeats(
  span: number,
  resolution: Resolution,
  current: LoopBeats = 16,
): LoopBeats {
  if (LOOP_BEATS.includes(current) && totalStepsFor(current, resolution) >= span) return current;
  const fit = LOOP_BEATS.find((beats) => totalStepsFor(beats, resolution) >= span);
  return fit ?? LOOP_BEATS[LOOP_BEATS.length - 1];
}

/** How many of those steps are drawn across the frame. */
export function visibleSteps(steps: number, zoom: Zoom): number {
  const safeSteps = Number.isFinite(steps) ? Math.max(1, Math.round(steps)) : BASE_STEPS;
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  const visible = Math.max(Math.min(4, safeSteps), Math.round(safeSteps / safeZoom));
  return Math.min(visible, safeSteps);
}

/**
 * Keep the playhead inside the window: when it steps out, pan once to bring it
 * back rather than following every step.
 */
export function alignViewStart(
  cursor: number,
  viewStart: number,
  visible: number,
  steps: number,
): number {
  const safeSteps = Number.isFinite(steps) ? Math.max(1, Math.round(steps)) : 1;
  const safeVisible = Number.isFinite(visible) ? Math.max(1, Math.min(safeSteps, Math.round(visible))) : 1;
  const maxStart = Math.max(0, safeSteps - safeVisible);
  const rawView = Number.isFinite(viewStart) ? Math.round(viewStart) : 0;
  const current = Math.min(Math.max(0, rawView), maxStart);
  if (!Number.isFinite(cursor)) return current;
  const at = Math.min(Math.max(0, Math.floor(cursor)), Math.max(0, safeSteps - 1));
  if (at < current) return Math.min(at, maxStart);
  if (at >= current + safeVisible) return Math.min(at - safeVisible + 1, maxStart);
  return current;
}

export function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return DEFAULT_BPM;
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}

/** One step is a division of a beat: sixteenth, thirty-second or sixty-fourth. */
export function stepDurationMs(bpm: number, resolution: Resolution = 1): number {
  return 60000 / clampBpm(bpm) / 4 / resolution;
}

export function noteKey(note: Pick<PatternNote, "pitch" | "step">): string {
  return `${note.pitch}:${note.step}`;
}

export function clampStep(step: number, steps: number = BASE_STEPS): number {
  const safeSteps = Number.isFinite(steps) ? Math.max(1, Math.round(steps)) : BASE_STEPS;
  if (!Number.isFinite(step)) return 0;
  const last = safeSteps - 1;
  return Math.min(last, Math.max(0, Math.round(step)));
}

export function clampLength(length: number, step = 0, steps: number = BASE_STEPS): number {
  const safeSteps = Number.isFinite(steps) ? Math.max(1, Math.round(steps)) : BASE_STEPS;
  const safeStep = Number.isFinite(step) ? Math.min(safeSteps - 1, Math.max(0, Math.round(step))) : 0;
  if (!Number.isFinite(length)) return 1;
  const room = Math.max(1, safeSteps - safeStep);
  return Math.min(Math.max(1, Math.round(length)), room);
}

export function findNoteAt(
  notes: readonly PatternNote[],
  pitch: number,
  step: number,
): PatternNote | undefined {
  return notes.find((n) => n.pitch === pitch && n.step === step);
}

/** A note whose span covers this step. */
export function findSpanningNote(
  notes: readonly PatternNote[],
  pitch: number,
  step: number,
): PatternNote | undefined {
  return notes.find((n) => n.pitch === pitch && step >= n.step && step < n.step + n.length);
}

export function addNote(
  notes: readonly PatternNote[],
  pitch: number,
  step: number,
  length = 1,
  steps: number = BASE_STEPS,
): PatternNote[] {
  if (!Number.isFinite(pitch)) return [...notes];
  const safePitch = Math.min(127, Math.max(0, Math.round(pitch)));
  const next = { pitch: safePitch, step: clampStep(step, steps), length: 0 };
  next.length = clampLength(length, next.step, steps);
  const without = notes.filter((n) => !(n.pitch === next.pitch && n.step === next.step));
  return sortNotes([...without, next]);
}

export function removeNote(
  notes: readonly PatternNote[],
  pitch: number,
  step: number,
): PatternNote[] {
  return notes.filter((n) => !(n.pitch === pitch && n.step === step));
}

/** Tap an empty cell to place one step; tap a placed note to lift it. */
export function toggleNote(
  notes: readonly PatternNote[],
  pitch: number,
  step: number,
  steps: number = BASE_STEPS,
): PatternNote[] {
  if (findNoteAt(notes, pitch, step)) return removeNote(notes, pitch, step);
  return addNote(notes, pitch, step, 1, steps);
}

export function resizeNote(
  notes: readonly PatternNote[],
  pitch: number,
  step: number,
  length: number,
  steps: number = BASE_STEPS,
): PatternNote[] {
  return notes.map((n) =>
    n.pitch === pitch && n.step === step
      ? { ...n, length: clampLength(length, step, steps) }
      : n,
  );
}

/**
 * Drag one note onto another cell: the source lifts, the target takes it, and
 * anything already sitting on that cell is replaced — the hand wins. The
 * length travels with the note and is clamped to what the loop still holds.
 */
export function moveNote(
  notes: readonly PatternNote[],
  pitch: number,
  step: number,
  toPitch: number,
  toStep: number,
  steps: number = BASE_STEPS,
): PatternNote[] {
  const source = findNoteAt(notes, pitch, step);
  if (!source) return [...notes];

  const target: PatternNote = {
    pitch: Math.round(toPitch),
    step: clampStep(toStep, steps),
    length: 0,
    ...copyNoteExpressions(source),
  };
  target.length = clampLength(source.length, target.step, steps);

  if (target.pitch === source.pitch && target.step === source.step) return [...notes];

  const without = notes.filter(
    (n) => !((n.pitch === target.pitch && n.step === target.step) || (n.pitch === source.pitch && n.step === source.step)),
  );
  return sortNotes([...without, target]);
}

export interface MoveSetResult {
  /** the whole pattern after the drag */
  pattern: PatternNote[];
  /** the notes that actually moved, in their new places — the new selection */
  moved: PatternNote[];
}

/**
 * Drag a whole selection by one delta at once.
 *
 * A group move is conservative where a single drag is not: a note that would
 * leave the loop, fall outside the frame, or land on a note that is not
 * coming along is left where it was. Nothing is overwritten and nothing is
 * lost — the selection simply reports what arrived.
 */
export function moveNoteSet(
  notes: readonly PatternNote[],
  moving: readonly Pick<PatternNote, "pitch" | "step">[],
  dPitch: number,
  dStep: number,
  steps: number = BASE_STEPS,
  bounds: { low: number; high: number },
): MoveSetResult {
  const keyOf = (pitch: number, step: number): string => `${pitch}:${step}`;
  const leaving = new Set(moving.map((n) => keyOf(n.pitch, n.step)));

  // cells that belong to notes staying behind, claimed before the drag starts
  const settled = new Set<string>();
  for (const note of notes) {
    if (!leaving.has(keyOf(note.pitch, note.step))) settled.add(keyOf(note.pitch, note.step));
  }

  const taken = new Set<string>();
  const pattern: PatternNote[] = [];
  const moved: PatternNote[] = [];

  for (const note of notes) {
    if (!leaving.has(keyOf(note.pitch, note.step))) {
      pattern.push({ ...note });
      continue;
    }

    const target = { pitch: note.pitch + dPitch, step: note.step + dStep };
    const room = target.step >= 0 && target.step < steps;
    const inside = target.pitch >= bounds.low && target.pitch <= bounds.high;
    const cell = keyOf(target.pitch, target.step);
    const blocked = settled.has(cell) || taken.has(cell);

    if (!room || !inside || blocked) {
      // it stays where it was, and holds its cell against the rest of the drag
      taken.add(keyOf(note.pitch, note.step));
      pattern.push({ ...note });
      continue;
    }

    taken.add(cell);
    const landed: PatternNote = {
      pitch: target.pitch,
      step: target.step,
      length: clampLength(note.length, target.step, steps),
      ...copyNoteExpressions(note),
    };
    pattern.push(landed);
    moved.push(landed);
  }

  return { pattern: sortNotes(pattern), moved };
}

export function notesStartingAt(notes: readonly PatternNote[], step: number): PatternNote[] {
  return notes.filter((n) => n.step === step);
}

export function notesSoundingAt(notes: readonly PatternNote[], step: number): PatternNote[] {
  return notes.filter((n) => step >= n.step && step < n.step + n.length);
}

export function sortNotes(notes: readonly PatternNote[]): PatternNote[] {
  return [...notes].sort((a, b) => (a.step === b.step ? a.pitch - b.pitch : a.step - b.step));
}

export function pitchesOf(notes: readonly PatternNote[]): number[] {
  return notes.map((n) => n.pitch);
}

export function nextStep(step: number, steps: number = BASE_STEPS): number {
  return (step + 1) % Math.max(1, steps);
}

export function patternIsEmpty(notes: readonly PatternNote[]): boolean {
  return notes.length === 0;
}

export function transposePattern(notes: readonly PatternNote[], semitones: number): PatternNote[] {
  return notes.map((n) => ({ ...n, pitch: n.pitch + semitones }));
}

/** The widest note in the loop, used to size the saved loop. */
export function patternSpan(notes: readonly PatternNote[]): number {
  return notes.reduce((max, n) => Math.max(max, n.step + n.length), 0);
}

/**
 * Rescale every note's step and length when switching timing division
 * (16th ↔ 32nd ↔ 64th) so notes remain anchored on their musical measure and
 * beat, deduplicating any coarse-grid collisions cleanly.
 */
export function rescalePattern(
  notes: readonly PatternNote[],
  fromResolution: Resolution,
  toResolution: Resolution,
): PatternNote[] {
  if (fromResolution === toResolution) return notes.map((n) => ({ ...n }));
  const factor = toResolution / fromResolution;
  const targetSteps = totalSteps(toResolution);
  const byCell = new Map<string, PatternNote>();

  for (const note of notes) {
    if (!Number.isFinite(note.pitch) || !Number.isFinite(note.step) || !Number.isFinite(note.length)) {
      continue;
    }
    const pitch = Math.min(127, Math.max(0, Math.round(note.pitch)));
    const step = clampStep(Math.round(note.step * factor), targetSteps);
    const length = clampLength(Math.max(1, Math.round(note.length * factor)), step, targetSteps);
    const key = `${pitch}:${step}`;
    const existing = byCell.get(key);
    if (!existing || length > existing.length) {
      byCell.set(key, { pitch, step, length, ...copyNoteExpressions(note) });
    }
  }

  return sortNotes([...byCell.values()]);
}
