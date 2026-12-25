import AsyncStorage from "@react-native-async-storage/async-storage";

import { INSTRUMENTS, type Instrument } from "@/lib/audio/synth";
import { clampBpm, copyNoteExpressions, sortNotes, type PatternNote } from "@/lib/music/sequencer";

const STORAGE_KEY = "chordtry.loops.v1";
/** everything saved before the loops rename still loads */
const LEGACY_KEY = "chordtry.favourites.v1";

const VALID_INSTRUMENTS = new Set<string>(INSTRUMENTS.map((i) => i.id));

export interface SavedLoop {
  id: string;
  /** the chord symbol captured at save time, e.g. "Am7" */
  symbol: string;
  /** spoken name captured at save time */
  name: string;
  notes: PatternNote[];
  bpm: number;
  /** the voice the loop was saved with */
  instrument?: Instrument;
  /** optional set-wide baseline effector values (100% backward-compatible when omitted) */
  attack?: number;
  delay?: number;
  volume?: number;
  createdAt: number;
}

/**
 * Validate and sanitize a raw storage entry so corrupted JSON, NaN fields,
 * out-of-range MIDI pitches, or unknown instruments never crash the app.
 */
export function sanitizeSavedLoop(value: unknown): SavedLoop | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Record<string, unknown>;
  if (typeof entry.id !== "string" || !entry.id.trim()) return null;
  if (typeof entry.symbol !== "string" || !Array.isArray(entry.notes)) return null;

  const byCell = new Map<string, PatternNote>();
  for (const raw of entry.notes) {
    if (!raw || typeof raw !== "object") continue;
    const n = raw as Record<string, unknown>;
    if (
      typeof n.pitch !== "number" ||
      typeof n.step !== "number" ||
      typeof n.length !== "number" ||
      !Number.isFinite(n.pitch) ||
      !Number.isFinite(n.step) ||
      !Number.isFinite(n.length)
    ) {
      continue;
    }
    const pitch = Math.min(108, Math.max(24, Math.round(n.pitch)));
    const step = Math.min(255, Math.max(0, Math.round(n.step)));
    const length = Math.min(256 - step, Math.max(1, Math.round(n.length)));
    const key = `${pitch}:${step}`;
    const prev = byCell.get(key);
    if (!prev || length > prev.length) {
      byCell.set(key, {
        pitch,
        step,
        length,
        ...copyNoteExpressions({
          attack: typeof n.attack === "number" ? n.attack : undefined,
          delay: typeof n.delay === "number" ? n.delay : undefined,
          volume: typeof n.volume === "number" ? n.volume : undefined,
        }),
      });
    }
  }

  const notes = sortNotes([...byCell.values()]);
  if (notes.length === 0) return null;

  const symbol = entry.symbol.trim().slice(0, 32) || "custom";
  const name =
    typeof entry.name === "string" && entry.name.trim()
      ? entry.name.trim().slice(0, 64)
      : "unclassified";
  const bpm = typeof entry.bpm === "number" ? clampBpm(entry.bpm) : clampBpm(Number.NaN);
  const createdAt =
    typeof entry.createdAt === "number" && Number.isFinite(entry.createdAt) ? entry.createdAt : 0;
  const instrument =
    typeof entry.instrument === "string" && VALID_INSTRUMENTS.has(entry.instrument)
      ? (entry.instrument as Instrument)
      : undefined;
  const clampExpr = (v: unknown): number | undefined =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : undefined;
  const attack = clampExpr(entry.attack);
  const delay = clampExpr(entry.delay);
  const volume = clampExpr(entry.volume);

  return {
    id: entry.id.trim(),
    symbol,
    name,
    notes,
    bpm,
    ...(instrument ? { instrument } : {}),
    ...(attack !== undefined ? { attack } : {}),
    ...(delay !== undefined ? { delay } : {}),
    ...(volume !== undefined ? { volume } : {}),
    createdAt,
  };
}

export function makeId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Distinct note signature used to keep duplicates out of the list. */
export function loopSignature(notes: readonly PatternNote[]): string {
  return notes
    .map((n) => `${n.pitch}:${n.step}:${n.length}`)
    .sort()
    .join("|");
}

async function readKey(key: string): Promise<SavedLoop[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean: SavedLoop[] = [];
    for (const item of parsed) {
      const sanitized = sanitizeSavedLoop(item);
      if (sanitized) clean.push(sanitized);
    }
    return clean;
  } catch {
    return [];
  }
}

export async function loadLoops(): Promise<SavedLoop[]> {
  const current = await readKey(STORAGE_KEY);
  if (current.length > 0) {
    return [...current].sort((a, b) => b.createdAt - a.createdAt);
  }

  const legacy = await readKey(LEGACY_KEY);
  if (legacy.length === 0) return [];
  const sorted = [...legacy].sort((a, b) => b.createdAt - a.createdAt);
  // carry the old list forward so nothing a player saved goes missing
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // readable either way; the next write lands on the current key
  }
  return sorted;
}

async function write(entries: SavedLoop[]): Promise<SavedLoop[]> {
  const sorted = [...entries].sort((a, b) => b.createdAt - a.createdAt).slice(0, 40);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // storage full or unavailable — the session keeps working in memory
  }
  return sorted;
}

export async function persistLoop(entry: SavedLoop): Promise<SavedLoop[]> {
  const existing = await loadLoops();
  const signature = loopSignature(entry.notes);
  const withoutDuplicate = existing.filter((item) => loopSignature(item.notes) !== signature);
  return write([entry, ...withoutDuplicate]);
}

export async function removeLoop(id: string): Promise<SavedLoop[]> {
  const existing = await loadLoops();
  return write(existing.filter((item) => item.id !== id));
}
