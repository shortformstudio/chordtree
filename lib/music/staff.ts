import { pitchLabels } from "./keyboardLayout";
import { isBlackKey, pitchClass, windowNotes } from "./pitch";

/**
 * Chromatic pitch class to letter, blank where a sharp falls.
 * index: 0 1 2 3 4 5 6 7 8 9 10 11  →  c # d # e f # g # a # b
 */
const LETTER_BY_CLASS = ["c", "", "d", "", "e", "f", "", "g", "", "a", "", "b"];

export interface StaffRow {
  midi: number;
  /** an accidental holds a band between the natural rows */
  black: boolean;
  /** count within its own group — naturals 0..14, accidentals 0..9 */
  index: number;
  /** naturals on an even index read as a rule; the rest sit in a space */
  onLine: boolean;
  /** vertical centre, already following the morph */
  center: number;
  /** the row's band on the staff, whole pixels, top row first */
  top: number;
  height: number;
}

/** One row's slice of the frame: whole pixels, measured from the top. */
export interface RowBand {
  top: number;
  height: number;
}

/**
 * Cut `count` rows across `height`, top row first.
 *
 * The edges are rounded once and shared by the bands either side of them, so
 * the staff tiles exactly — no hairline gaps, no overlaps, and neighbouring
 * heights never differ by more than a pixel however the frame divides.
 */
export function rowBands(count: number, height: number): RowBand[] {
  const rows = Number.isFinite(count) ? Math.max(0, Math.round(count)) : 0;
  const box = Number.isFinite(height) ? Math.max(0, Math.round(height)) : 0;
  if (rows === 0) return [];

  const edges: number[] = [];
  for (let i = 0; i <= rows; i += 1) edges.push(Math.round((i * box) / rows));

  const bands: RowBand[] = [];
  for (let i = 0; i < rows; i += 1) {
    bands.push({ top: edges[i], height: edges[i + 1] - edges[i] });
  }
  return bands;
}

/**
 * The band a pitch's row occupies. `column` counts low to high, the way the
 * frame lists its pitches; the bands run top down, so they are read in reverse.
 */
export function bandAt(column: number, count: number, height: number): RowBand {
  const bands = rowBands(count, height);
  const index = Math.min(Math.max(0, count - 1 - Math.round(column)), Math.max(0, bands.length - 1));
  return bands[index] ?? { top: 0, height: 0 };
}

/**
 * Which row a canvas y lands in, counting low to high — the inverse of
 * `bandAt`, so a drag maps back onto the pitch it points at.
 */
export function rowAtY(y: number, count: number, height: number): number {
  const bands = rowBands(count, height);
  if (bands.length === 0) return 0;
  const probe = Number.isFinite(y) ? y : 0;
  for (let i = 0; i < bands.length; i += 1) {
    const band = bands[i];
    if (probe < band.top + band.height) return Math.min(Math.max(0, count - 1 - i), count - 1);
  }
  return 0;
}

/**
 * One row per pitch in the frame, arranged the way paper reads it: naturals
 * alternate line and space, accidentals keep to the quiet bands.
 *
 * Centres come from the same geometry as the keys, so the letters in the
 * gutter always land on the row they name.
 */
export function staffRows(
  windowStart: number,
  height: number,
  progress = 0,
): StaffRow[] {
  const labels = pitchLabels(windowStart, height, progress);
  const bands = rowBands(labels.length, height);
  let naturalIndex = 0;
  let accidentalIndex = 0;

  return labels.map((label, position) => {
    const black = label.black;
    const index = black ? accidentalIndex++ : naturalIndex++;
    // bands run top down, the pitch list runs low to high — read it in reverse
    const band = bands[labels.length - 1 - position] ?? { top: 0, height: 0 };
    return {
      midi: label.midi,
      black,
      index,
      onLine: !black && index % 2 === 0,
      center: label.center,
      top: band.top,
      height: band.height,
    };
  });
}

/** The letters beside the staff — naturals only, low to high: c d e f g a b … */
export function naturalLetters(windowStart: number, rows?: number): string[] {
  return windowNotes(windowStart, rows)
    .filter((midi) => !isBlackKey(midi))
    .map((midi) => LETTER_BY_CLASS[pitchClass(midi)] ?? "");
}

export interface MeasurePlan {
  /** divisions that make one beat */
  stepsPerBeat: number;
  /** heavier line every beat */
  beatEvery: number;
  /** heaviest line every four beats — one measure spans the whole loop */
  barEvery: number;
}

/**
 * How the time axis is cut.
 * The loop is four beats whatever the resolution, so one measure covers it,
 * and only the weight of the lines changes as the grid gets finer.
 */
export function measurePlan(resolution: number): MeasurePlan {
  const safe =
    Number.isFinite(resolution) && resolution >= 1 ? Math.round(resolution) : 1;
  const stepsPerBeat = 4 * safe;
  return { stepsPerBeat, beatEvery: stepsPerBeat, barEvery: stepsPerBeat * 4 };
}

/**
 * Whole-pixel position for the nth of `count` divisions across `width`.
 * Rounding the absolute position rather than adding a step width means the
 * last line lands exactly on the edge at every zoom, with no drift.
 */
export function divisionLine(column: number, count: number, width: number): number {
  if (count <= 0 || width <= 0) return 0;
  const clamped = Math.min(Math.max(0, Math.round(column)), count);
  return Math.round((clamped * width) / count);
}
