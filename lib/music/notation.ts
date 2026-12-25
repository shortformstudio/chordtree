import { quantiseAttack, quantiseDelay } from "@/lib/audio/synth";
import { detectKey, type KeyResult } from "@/lib/music/analysis";
import { pitchClass } from "@/lib/music/pitch";
import type { PatternNote, Resolution } from "@/lib/music/sequencer";

export type DynamicMarking = "ppp" | "pp" | "p" | "mp" | "mf" | "f" | "ff" | "fff";

export interface NotatedEvent {
  pitch: number;
  spelling: string;
  measure: number;
  beat: number;
  rhythm: string;
  durationSteps: number;
  dynamic: DynamicMarking;
  midiVelocity: number;
  attackMs: number;
  articulation: string;
  delayMs: number;
  delayAnnotation: string;
}

export interface NotatedScore {
  key: KeyResult | null;
  keyLabel: string;
  bpm: number;
  timeSignature: "4/4";
  resolution: Resolution;
  events: NotatedEvent[];
}

const SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
const FLAT_TONICS = new Set([5, 10, 3, 8, 1, 6]); // F, Bb, Eb, Ab, Db, Gb

/** Map normalized 0..1 volume onto standard engraved dynamic markings. */
export function volumeToDynamic(volume: number): DynamicMarking {
  const v = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.8;
  if (v < 0.12) return "ppp";
  if (v < 0.24) return "pp";
  if (v < 0.38) return "p";
  if (v < 0.52) return "mp";
  if (v < 0.68) return "mf";
  if (v < 0.82) return "f";
  if (v < 0.94) return "ff";
  return "fff";
}

/** Map normalized 0..1 attack onto written articulation / onset markings. */
export function attackToArticulation(attack: number): { ms: number; label: string } {
  const ms = Math.round(quantiseAttack(attack) * 1000);
  if (ms <= 5) return { ms, label: "marcato" };
  if (ms <= 35) return { ms, label: "normal" };
  if (ms <= 120) return { ms, label: "tenuto" };
  if (ms <= 300) return { ms, label: "dolce (soft attack)" };
  return { ms, label: "swell (cresc. attack)" };
}

/** Map normalized 0..1 delay onto written echo / delay annotation. */
export function delayToAnnotation(delay: number): { ms: number; label: string } {
  const ms = Math.round(quantiseDelay(delay) * 1000);
  if (ms <= 0) return { ms: 0, label: "dry" };
  return { ms, label: `echo ${ms}ms` };
}

/** Convert step length and grid resolution into a human-readable rhythmic duration. */
export function stepsToRhythm(length: number, resolution: Resolution): string {
  const quarterSteps = 4 * resolution;
  const beats = length / quarterSteps;
  if (beats >= 3.8) return "whole";
  if (beats >= 2.8) return "dotted half";
  if (beats >= 1.8) return "half";
  if (beats >= 1.35) return "dotted quarter";
  if (beats >= 0.9) return "quarter";
  if (beats >= 0.68) return "dotted eighth";
  if (beats >= 0.45) return "eighth";
  if (beats >= 0.22) return "sixteenth";
  if (beats >= 0.11) return "thirty-second";
  return "sixty-fourth";
}

function spellMidi(midi: number, useFlats: boolean): string {
  const safe = Math.min(108, Math.max(0, Math.round(midi)));
  const pc = pitchClass(safe);
  const oct = Math.floor(safe / 12) - 1;
  const name = useFlats ? FLAT_NAMES[pc] : SHARP_NAMES[pc];
  return `${name}${oct}`;
}

/**
 * Translate a chordtree pattern and its per-note / set-wide Attack, Delay, and
 * Volume expressions into precise written music notation metadata.
 */
export function translatePatternToNotation(
  pattern: readonly PatternNote[],
  bpm: number,
  resolution: Resolution,
  defaults: { attack: number; delay: number; volume: number },
): NotatedScore {
  const key = detectKey(pattern.map((n) => n.pitch));
  const useFlats = key ? FLAT_TONICS.has(key.tonic) : false;
  const barSteps = 16 * resolution;
  const beatSteps = 4 * resolution;

  const events: NotatedEvent[] = pattern.map((note) => {
    const effAttack = note.attack ?? defaults.attack;
    const effDelay = note.delay ?? defaults.delay;
    const effVolume = note.volume ?? defaults.volume;
    const atk = attackToArticulation(effAttack);
    const dly = delayToAnnotation(effDelay);
    const clampedVol = Math.min(1, Math.max(0, Number.isFinite(effVolume) ? effVolume : 0.8));

    return {
      pitch: note.pitch,
      spelling: spellMidi(note.pitch, useFlats),
      measure: Math.floor(note.step / barSteps) + 1,
      beat: Number(((note.step % barSteps) / beatSteps + 1).toFixed(2)),
      rhythm: stepsToRhythm(note.length, resolution),
      durationSteps: note.length,
      dynamic: volumeToDynamic(clampedVol),
      midiVelocity: Math.round(clampedVol * 127),
      attackMs: atk.ms,
      articulation: atk.label,
      delayMs: dly.ms,
      delayAnnotation: dly.label,
    };
  });

  return {
    key,
    keyLabel: key ? key.name : "—",
    bpm,
    timeSignature: "4/4",
    resolution,
    events,
  };
}
