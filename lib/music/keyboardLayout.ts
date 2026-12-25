import { isBlackKey, windowNotes, whiteNotesInWindow } from "./pitch";

/**
 * Geometry for one surface in two states.
 *
 * Time runs across the frame and pitch ascends upward, so both states are
 * rows: the grid gives every semitone an equal row, the piano gives each
 * natural a taller row with the accidentals reduced to short bars sitting on
 * the seam between their two neighbours.
 *
 * The morph interpolates between the two sets of numbers, so both are
 * computed here where they can be checked directly.
 */
export interface KeyGeometry {
  midi: number;
  black: boolean;
  /** grid: equal rows for every semitone in the frame */
  grid: { left: number; top: number; width: number; height: number };
  /** piano: natural keys full width, accidentals raised to the right edge */
  piano: { left: number; top: number; width: number; height: number };
}

export const BLACK_HEIGHT_RATIO = 0.62;
export const BLACK_WIDTH_RATIO = 0.62;

/** Interpolate a key's box between the two states, 0 = grid, 1 = piano. */
export function lerpBox(
  key: KeyGeometry,
  progress: number,
): { left: number; top: number; width: number; height: number } {
  const t = Number.isNaN(progress) ? 0 : Math.min(1, Math.max(0, progress));
  const mix = (a: number, b: number): number => a + (b - a) * t;
  return {
    left: mix(key.grid.left, key.piano.left),
    top: mix(key.grid.top, key.piano.top),
    width: mix(key.grid.width, key.piano.width),
    height: mix(key.grid.height, key.piano.height),
  };
}

export interface PitchLabel {
  midi: number;
  black: boolean;
  /** vertical centre in the frame, already following the morph */
  center: number;
}

/**
 * Where each pitch's label sits beside the frame.
 * Derived from the same geometry as the keys so the gutter tracks the morph.
 */
export function pitchLabels(
  windowStart: number,
  height: number,
  progress: number,
): PitchLabel[] {
  return keyboardLayout(windowStart, 1, height).map((key) => {
    const box = lerpBox(key, progress);
    return { midi: key.midi, black: key.black, center: box.top + box.height / 2 };
  });
}

export function keyboardLayout(
  windowStart: number,
  width: number,
  height: number,
): KeyGeometry[] {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 0;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 0;
  const notes = windowNotes(windowStart);
  const naturals = whiteNotesInWindow(windowStart);

  const rowHeight = notes.length > 0 ? safeHeight / notes.length : 0;
  const naturalHeight = naturals.length > 0 ? safeHeight / naturals.length : 0;
  const blackHeight = naturalHeight * BLACK_HEIGHT_RATIO;
  const blackWidth = safeWidth * BLACK_WIDTH_RATIO;

  let naturalIndex = 0;
  return notes.map((midi) => {
    const column = notes.indexOf(midi);
    const black = isBlackKey(midi);
    const naturalsBelow = naturalIndex;

    // naturals advance one key each; accidentals share the seam they sit on
    if (!black) naturalIndex += 1;

    const grid = {
      left: 0,
      top: (notes.length - 1 - column) * rowHeight,
      width: safeWidth,
      height: rowHeight,
    };

    // a window not aligned to C can open or close on a sharp, which leaves its
    // seam outside the frame — hold those keys against the edge instead
    const rawPianoTop = black
      ? (naturals.length - 1 - (naturalsBelow - 1)) * naturalHeight - blackHeight / 2
      : (naturals.length - 1 - naturalsBelow) * naturalHeight;
    const pianoTop = black
      ? Math.min(Math.max(rawPianoTop, 0), Math.max(0, safeHeight - blackHeight))
      : rawPianoTop;

    const piano = black
      ? { left: safeWidth - blackWidth, top: pianoTop, width: blackWidth, height: blackHeight }
      : { left: 0, top: rawPianoTop, width: safeWidth, height: naturalHeight };

    return { midi, black, grid, piano };
  });
}
