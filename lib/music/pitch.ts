/**
 * The staff is the full piano compass, A0 (21) to C8 (108).
 * The frame shows one octave at a time, C to C, and the letter column drags
 * the view up or down the keyboard within an octave and a half either side
 * of where it started.
 */

export const MIDI_MIN = 21;
export const MIDI_MAX = 108;
export const WINDOW_SEMITONES = 12;
export const WINDOW_COLUMNS = WINDOW_SEMITONES + 1;
/** how far the view may travel from where it began, in semitones */
export const WINDOW_SCROLL = 18;
/** the octave the view opens on */
export const DEFAULT_WINDOW_START = 60;
/** Steps in a four-beat loop at the base resolution of sixteenths. */
export const BASE_STEPS = 16;

const SHARP_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
] as const;

const BLACK_CLASSES = new Set([1, 3, 6, 8, 10]);

export function pitchClass(midi: number): number {
  return ((Math.round(midi) % 12) + 12) % 12;
}

export function isBlackKey(midi: number): boolean {
  return BLACK_CLASSES.has(pitchClass(midi));
}

export function pitchClassName(pc: number): string {
  return SHARP_NAMES[pitchClass(pc)];
}

/** Scientific pitch notation: 60 -> "C4". */
export function noteLabel(midi: number): string {
  return `${pitchClassName(midi)}${Math.floor(midi / 12) - 1}`;
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Hold the frame inside the keyboard *and* inside its travel: an octave and
 * a half either side of the octave it opened on, so the lever always has a
 * stop at both ends instead of running off the compass.
 */
export function clampWindowStart(
  start: number,
  base: number = DEFAULT_WINDOW_START,
): number {
  const rounded = Math.round(start);
  const low = Math.max(MIDI_MIN, base - WINDOW_SCROLL);
  const high = Math.min(MIDI_MAX - WINDOW_SEMITONES, base + WINDOW_SCROLL);
  return Math.min(Math.max(rounded, low), high);
}

/** The 25 pitches inside the frame, low to high. */
export function windowNotes(start: number, rows: number = WINDOW_COLUMNS): number[] {
  const base = clampWindowStart(start);
  // a taller frame reveals more pitch rows, but never past the top of the keyboard
  const wanted = Number.isFinite(rows) ? Math.max(WINDOW_COLUMNS, Math.round(rows)) : WINDOW_COLUMNS;
  const count = Math.min(wanted, MIDI_MAX - base + 1);
  return Array.from({ length: count }, (_, i) => base + i);
}

export function whiteNotesInWindow(start: number): number[] {
  return windowNotes(start).filter((n) => !isBlackKey(n));
}

export function whiteKeyCount(start: number): number {
  return whiteNotesInWindow(start).length;
}

/** Index of a pitch among the frame's white keys, or -1. */
export function whiteIndexOf(start: number, midi: number): number {
  return whiteNotesInWindow(start).indexOf(midi);
}

/** Shift the frame by whole octaves, clamped to the keyboard. */
export function shiftWindowByOctaves(start: number, octaves: number): number {
  return clampWindowStart(start + octaves * 12);
}

/** Centre the frame on a pitch, keeping it aligned to C where possible. */
export function centerWindowOn(midi: number): number {
  return clampWindowStart(midi - Math.floor(WINDOW_SEMITONES / 2));
}
