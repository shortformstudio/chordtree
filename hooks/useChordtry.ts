import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createAudioEngine, type AudioEngine } from "@/lib/audio/engine";
import { attackLabel, delayLabel, type Instrument } from "@/lib/audio/synth";
import {
  overlayNotes,
  quantizePerformance,
  splitLoopSpan,
  summarizePerformance,
  wrapStep,
  type PerformanceSummary,
} from "@/lib/music/analysis";
import { detectChord, type ChordResult } from "@/lib/music/chords";
import { analyzeHarmonicTree, type HarmonicTreeAnalysis } from "@/lib/music/chordTree";
import {
  clampWindowStart,
  DEFAULT_WINDOW_START,
  shiftWindowByOctaves,
  WINDOW_COLUMNS,
} from "@/lib/music/pitch";
import {
  addNote,
  alignViewStart,
  clampBpm,
  clampLength,
  clampStep,
  DEFAULT_BPM,
  findNoteAt,
  findSpanningNote,
  fittingLoopBeats,
  LOOP_BEATS,
  moveNote,
  moveNoteSet,
  noteKey,
  notesStartingAt,
  patternSpan,
  removeNote,
  rescalePattern,
  RESOLUTIONS,
  resizeNote,
  stepDurationMs,
  stepsPerMeasure,
  totalStepsFor,
  VISIBLE_COLUMNS,
  visibleSteps,
  type LoopBeats,
  type PatternNote,
  type Resolution,
  type Zoom,
} from "@/lib/music/sequencer";
import { loadLoops, makeId, persistLoop, removeLoop, type SavedLoop } from "@/lib/loops";
import { useAudioAnalysis, type AudioAnalysisState } from "./useAudioAnalysis";

export type MarqueePhase =
  | "cta"
  | "listening"
  | "transposing"
  | "done"
  | "playing"
  | "paused"
  | "matrix"
  | "info"
  | "armed";

export const DEFAULT_MARQUEE_CTA = "arm the ear · audio to midi on playback";

const DEFAULT_VOLUME = 0.8;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

/** Marquee line for the two independent solos — both off means both sets play. */
function soloText(original: boolean, tree: boolean): string {
  if (original && tree) return "solo · original + tree";
  if (original) return "solo · original only";
  if (tree) return "solo · tree only";
  return "both sets playing";
}

export interface ChordtryApi {
  pattern: PatternNote[];
  windowStart: number;
  bpm: number;
  /** 0 = grid view, 1 = piano view */
  morph: number;
  resolution: Resolution;
  zoom: Zoom;
  viewStart: number;
  visible: number;
  steps: number;
  running: boolean;
  paused: boolean;
  cursor: number | null;
  timeline: number | null;
  liveNotes: PatternNote[];
  harmonicTree: HarmonicTreeAnalysis;
  variationIndex: number;
  variationNotes: PatternNote[];
  isFullTimeline: boolean;
  chordTreeOpen: boolean;
  sounding: number[];
  held: number[];
  chord: ChordResult | null;
  selected: PatternNote[];
  loops: SavedLoop[];
  instrument: Instrument;
  reverb: number;
  reverbOn: boolean;
  /** effective displayed 0..1 attack knob value (group selection or set-wide global) */
  attack: number;
  /** effective displayed 0..1 delay knob value (group selection or set-wide global) */
  delay: number;
  /** effective displayed 0..1 volume knob value (group selection or set-wide global) */
  volume: number;
  /** set-wide baseline volume (for rendering default velocity bars on blocks) */
  globalVolume: number;
  listening: boolean;
  transposing: boolean;
  marqueeText: string;
  marqueePhase: MarqueePhase;
  bpmArm: boolean;
  micMonitor: boolean;
  /** compositional loop length in beats — sets grid space and loop timing */
  loopBeats: LoopBeats;
  /** solo the blue original notes on their own (both solos off = both play) */
  soloOriginal: boolean;
  /** solo the gold chordtree notes on their own (both solos off = both play) */
  soloTree: boolean;
  /** metronome click on every beat, accented on each downbeat */
  metronomeOn: boolean;
  /** armed audio→midi: the detected pitch is written onto the grid on every playback step */
  armed: boolean;
  analysisState: AudioAnalysisState;
  analysisLevel: number;
  activePitch: number | null;
  detectedBpm: number | null;
  analysisSummary: PerformanceSummary | null;
  canUndo: boolean;
  canRedo: boolean;
  /** tap an empty spot on the grid: unselects if notes are selected, else spawns a full box note */
  toggleCell: (pitch: number, step: number) => void;
  /** tap an existing note block: selects it for effect matrix, or removes if already lone-selected */
  tapNoteBlock: (note: PatternNote) => void;
  clearSelection: () => void;
  selectNote: (note: PatternNote | null) => void;
  selectNotes: (notes: PatternNote[]) => void;
  nudgeLength: (delta: number) => void;
  resizeNoteAt: (pitch: number, step: number, length: number) => void;
  moveNoteAt: (pitch: number, step: number, toPitch: number, toStep: number) => void;
  scrollWindow: (delta: number) => void;
  deleteSelected: () => void;
  shiftWindow: (octaves: number) => void;
  setBpm: (bpm: number) => void;
  setMorph: (value: number) => void;
  setResolution: (resolution: Resolution) => void;
  setZoom: (zoom: Zoom) => void;
  setViewStart: (step: number) => void;
  zoomAt: (targetVisible: number, anchorRatio?: number) => void;
  cancelTapToggle: () => void;
  panView: (direction: -1 | 1) => void;
  playLoop: () => void;
  pauseLoop: () => void;
  toggleLoop: () => void;
  seekTo: (step: number) => void;
  reorientFullTimeline: () => void;
  cycleResolution: () => void;
  toggleListen: () => void;
  toggleMicMonitor: () => void;
  /** arm / disarm audio→midi transcription for the next playbacks */
  toggleArm: () => void;
  /** resize-handle focus: keeps an existing multi-note group intact */
  focusNoteForEdit: (note: PatternNote) => void;
  setLoopBeats: (beats: LoopBeats) => void;
  setSoloOriginal: (solo: boolean) => void;
  setSoloTree: (solo: boolean) => void;
  toggleMetronome: () => void;
  /** how many pitch rows the frame currently shows (drives drag bounds) */
  setWindowRows: (rows: number) => void;
  openChordTree: () => void;
  closeChordTree: () => void;
  setVariationIndex: (index: number) => void;
  commitVariation: () => void;
  toggleBpmArm: () => void;
  setInstrument: (instrument: Instrument) => void;
  setReverb: (amount: number) => void;
  toggleReverb: () => void;
  setAttack: (amount: number) => void;
  setDelay: (amount: number) => void;
  setVolume: (amount: number) => void;
  pressKey: (midi: number) => void;
  releaseKey: (midi: number) => void;
  undo: () => void;
  redo: () => void;
  saveLoop: () => Promise<void>;
  loadLoop: (id: string) => void;
  deleteLoop: (id: string) => Promise<void>;
  clearLoop: () => void;
}

export function useChordtry(): ChordtryApi {
  const [pattern, setPatternState] = useState<PatternNote[]>([]);
  const [windowStart, setWindowStart] = useState(() => clampWindowStart(DEFAULT_WINDOW_START));
  const [bpm, setBpmState] = useState(DEFAULT_BPM);
  const [morph, setMorphState] = useState(0);
  const [resolution, setResolutionState] = useState<Resolution>(1);
  const [zoom, setZoomState] = useState<Zoom>(1);
  const [viewStart, setViewStartState] = useState(0);
  const [customVisible, setCustomVisible] = useState<number | null>(null);
  const [fullEnvelope, setFullEnvelope] = useState(false);
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [chordTreeOpen, setChordTreeOpen] = useState(false);
  const [variationIndex, setVariationIndexState] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const [timeline, setTimeline] = useState<number | null>(null);
  const [liveNotes, setLiveNotes] = useState<PatternNote[]>([]);
  const [sounding, setSounding] = useState<number[]>([]);
  const [held, setHeld] = useState<number[]>([]);
  const [selected, setSelected] = useState<PatternNote[]>([]);
  const [loops, setLoops] = useState<SavedLoop[]>([]);
  const [instrument, setInstrumentState] = useState<Instrument>("rhodes");
  const [reverb, setReverbState] = useState(0.3);
  const [reverbOn, setReverbOn] = useState(false);

  // Set-wide global expression settings (recalibrated onto knobs whenever selection is cleared)
  const [globalAttack, setGlobalAttack] = useState(0);
  const [globalDelay, setGlobalDelay] = useState(0);
  const [globalVolume, setGlobalVolume] = useState(DEFAULT_VOLUME);

  const [listening, setListening] = useState(false);
  const [transposing, setTransposing] = useState(false);
  const [marqueeOverride, setMarqueeOverride] = useState<{
    text: string;
    phase: MarqueePhase;
  } | null>(null);
  const [bpmArm, setBpmArm] = useState(false);
  const [micMonitor, setMicMonitor] = useState(false);
  const [loopBeats, setLoopBeatsState] = useState<LoopBeats>(16);
  const [soloOriginal, setSoloOriginalState] = useState(false);
  const [soloTree, setSoloTreeState] = useState(false);
  const [windowRows, setWindowRowsState] = useState<number>(WINDOW_COLUMNS);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [armed, setArmed] = useState(false);
  const [analysisSummary, setAnalysisSummary] = useState<PerformanceSummary | null>(null);

  const steps = useMemo(() => totalStepsFor(loopBeats, resolution), [loopBeats, resolution]);
  const visible = useMemo(() => {
    if (fullEnvelope) return steps;
    if (customVisible !== null) return Math.min(steps, Math.max(8, Math.round(customVisible)));
    return Math.min(VISIBLE_COLUMNS, visibleSteps(steps, zoom));
  }, [customVisible, fullEnvelope, steps, zoom]);

  const treeCacheRef = useRef<{ key: string; tree: HarmonicTreeAnalysis } | null>(null);
  const harmonicTree = useMemo(() => {
    const key = `${resolution}@${windowStart}@${steps}@${pattern
      .map((n) => `${n.pitch}:${n.step}:${n.length}`)
      .join("|")}`;
    if (treeCacheRef.current && treeCacheRef.current.key === key) {
      return treeCacheRef.current.tree;
    }
    const tree = analyzeHarmonicTree(pattern, resolution, windowStart, steps);
    treeCacheRef.current = { key, tree };
    return tree;
  }, [pattern, resolution, windowStart, steps]);
  const safeVarIndex =
    variationIndex >= 0 && variationIndex < harmonicTree.variations.length ? variationIndex : 0;
  const variationNotes = useMemo(
    () => (safeVarIndex > 0 ? harmonicTree.variations[safeVarIndex]?.notes ?? [] : []),
    [harmonicTree, safeVarIndex],
  );

  // Resolve active selected notes against current pattern so knobs reflect group expressions
  const selectedInPattern = useMemo(() => {
    if (selected.length === 0) return [];
    const keys = new Set(selected.map(noteKey));
    return pattern.filter((n) => keys.has(noteKey(n)));
  }, [pattern, selected]);

  const shownAttack = useMemo(() => {
    if (selectedInPattern.length === 0) return globalAttack;
    const sum = selectedInPattern.reduce((acc, n) => acc + (n.attack ?? globalAttack), 0);
    return clamp01(sum / selectedInPattern.length);
  }, [globalAttack, selectedInPattern]);

  const shownDelay = useMemo(() => {
    if (selectedInPattern.length === 0) return globalDelay;
    const sum = selectedInPattern.reduce((acc, n) => acc + (n.delay ?? globalDelay), 0);
    return clamp01(sum / selectedInPattern.length);
  }, [globalDelay, selectedInPattern]);

  const shownVolume = useMemo(() => {
    if (selectedInPattern.length === 0) return globalVolume;
    const sum = selectedInPattern.reduce((acc, n) => acc + (n.volume ?? globalVolume), 0);
    return clamp01(sum / selectedInPattern.length);
  }, [globalVolume, selectedInPattern]);

  const engineRef = useRef<AudioEngine | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transposeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const releaseTimers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const patternRef = useRef<PatternNote[]>(pattern);
  const selectedRef = useRef<PatternNote[]>(selected);
  const chordTreeOpenRef = useRef(chordTreeOpen);
  const variationNotesRef = useRef<PatternNote[]>(variationNotes);
  const viewStartRef = useRef(viewStart);
  const pausedRef = useRef(false);
  const pausedTimelineRef = useRef<number | null>(null);
  const tapUndoArmedRef = useRef(false);
  const analysisStateRef = useRef<AudioAnalysisState>("idle");
  const bpmRef = useRef(bpm);
  const stepRef = useRef(0);
  const soundingCounts = useRef(new Map<number, number>());
  const runningRef = useRef(false);
  const cursorRef = useRef<number | null>(null);
  const instrumentRef = useRef<Instrument>(instrument);
  const reverbRef = useRef(reverb);
  const reverbOnRef = useRef(reverbOn);
  const globalAttackRef = useRef(globalAttack);
  const globalDelayRef = useRef(globalDelay);
  const globalVolumeRef = useRef(globalVolume);
  const resolutionRef = useRef<Resolution>(resolution);
  const stepsRef = useRef(steps);
  const visibleRef = useRef(visible);
  const windowStartRef = useRef(windowStart);
  const heldRef = useRef<number[]>(held);
  const listeningRef = useRef(listening);
  const loopBeatsRef = useRef<LoopBeats>(loopBeats);
  const soloOriginalRef = useRef(soloOriginal);
  const soloTreeRef = useRef(soloTree);
  const windowRowsRef = useRef<number>(windowRows);
  const metronomeRef = useRef(metronomeOn);
  const armedRef = useRef(armed);
  /** latest detected pitch, read by the playback tick while armed */
  const activePitchRef = useRef<number | null>(null);
  /** one undo entry per arm session; the note currently being written */
  const armSessionRef = useRef(0);
  const armActiveRef = useRef<PatternNote | null>(null);
  const listenStartStepRef = useRef(0);
  const takeIdRef = useRef(0);
  const takeBasePatternRef = useRef<PatternNote[]>([]);
  const takeUndoPushedRef = useRef(false);
  const recordingPhaseRef = useRef({
    startStep: 0,
    elapsedSteps: 0,
    lastAt: 0,
    listenStartMs: 0,
  });
  const activeNotePhaseRef = useRef<{
    midi: number;
    startMs: number;
    rawStartStep: number;
  } | null>(null);
  const loopStepAnchorRef = useRef<{ step: number; at: number }>({ step: 0, at: 0 });
  const liveCompletedRef = useRef<PatternNote[]>([]);
  const liveActiveSpansRef = useRef<PatternNote[]>([]);

  /** undo / redo stacks over pattern notes and set-wide effector knobs. */
  interface HistorySnapshot {
    notes: PatternNote[];
    globalAttack: number;
    globalDelay: number;
    globalVolume: number;
  }
  const pastRef = useRef<HistorySnapshot[]>([]);
  const futureRef = useRef<HistorySnapshot[]>([]);
  const lastHistoryKeyRef = useRef<{ key: string; at: number } | null>(null);
  const [, setHistoryVersion] = useState(0);

  const pushHistoryIfNeeded = useCallback((historyKey?: string) => {
    const now = Date.now();
    const last = lastHistoryKeyRef.current;
    const coalesced =
      !!historyKey &&
      !!last &&
      last.key === historyKey &&
      (historyKey.startsWith("take:") || now - last.at < 650);

    if (!coalesced) {
      pastRef.current = [
        ...pastRef.current.slice(-99),
        {
          notes: patternRef.current.map((note) => ({ ...note })),
          globalAttack: globalAttackRef.current,
          globalDelay: globalDelayRef.current,
          globalVolume: globalVolumeRef.current,
        },
      ];
      futureRef.current = [];
      setHistoryVersion((version) => version + 1);
    }
    lastHistoryKeyRef.current = historyKey ? { key: historyKey, at: now } : null;
  }, []);

  const commitPattern = useCallback(
    (
      updater: PatternNote[] | ((current: PatternNote[]) => PatternNote[]),
      historyKey?: string,
    ): PatternNote[] => {
      const previous = patternRef.current;
      const next =
        typeof updater === "function"
          ? (updater as (current: PatternNote[]) => PatternNote[])(previous)
          : updater;
      if (next === previous) return previous;

      pushHistoryIfNeeded(historyKey);
      patternRef.current = next;
      setPatternState(next);
      return next;
    },
    [pushHistoryIfNeeded],
  );

  const undo = useCallback(() => {
    const past = pastRef.current;
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    pastRef.current = past.slice(0, -1);
    futureRef.current = [
      ...futureRef.current.slice(-99),
      {
        notes: patternRef.current.map((note) => ({ ...note })),
        globalAttack: globalAttackRef.current,
        globalDelay: globalDelayRef.current,
        globalVolume: globalVolumeRef.current,
      },
    ];
    const restored = previous.notes.map((note) => ({ ...note }));
    patternRef.current = restored;
    setPatternState(restored);
    globalAttackRef.current = previous.globalAttack;
    globalDelayRef.current = previous.globalDelay;
    globalVolumeRef.current = previous.globalVolume;
    setGlobalAttack(previous.globalAttack);
    setGlobalDelay(previous.globalDelay);
    setGlobalVolume(previous.globalVolume);
    selectedRef.current = [];
    setSelected([]);
    lastHistoryKeyRef.current = null;
    setHistoryVersion((version) => version + 1);
  }, []);

  const redo = useCallback(() => {
    const future = futureRef.current;
    if (future.length === 0) return;
    const next = future[future.length - 1];
    futureRef.current = future.slice(0, -1);
    pastRef.current = [
      ...pastRef.current.slice(-99),
      {
        notes: patternRef.current.map((note) => ({ ...note })),
        globalAttack: globalAttackRef.current,
        globalDelay: globalDelayRef.current,
        globalVolume: globalVolumeRef.current,
      },
    ];
    const restored = next.notes.map((note) => ({ ...note }));
    patternRef.current = restored;
    setPatternState(restored);
    globalAttackRef.current = next.globalAttack;
    globalDelayRef.current = next.globalDelay;
    globalVolumeRef.current = next.globalVolume;
    setGlobalAttack(next.globalAttack);
    setGlobalDelay(next.globalDelay);
    setGlobalVolume(next.globalVolume);
    selectedRef.current = [];
    setSelected([]);
    lastHistoryKeyRef.current = null;
    setHistoryVersion((version) => version + 1);
  }, []);

  const advanceRecordingPhase = useCallback((now = Date.now()): number => {
    const phase = recordingPhaseRef.current;
    const dt = Math.max(0, now - phase.lastAt);
    if (dt > 0) {
      phase.elapsedSteps += dt / stepDurationMs(bpmRef.current, resolutionRef.current);
      phase.lastAt = now;
    }
    return phase.startStep + phase.elapsedSteps;
  }, []);

  const releaseHeldOutsideWindow = useCallback((nextWindowStart: number) => {
    const low = nextWindowStart;
    const high = nextWindowStart + windowRowsRef.current - 1;
    const current = heldRef.current;
    if (current.length === 0) return;
    const escaping = current.filter((m) => m < low || m > high);
    if (escaping.length === 0) return;
    for (const midi of escaping) engineRef.current?.noteOff(midi);
    const remaining = current.filter((m) => m >= low && m <= high);
    heldRef.current = remaining;
    setHeld(remaining);
  }, []);

  const releaseAllHeld = useCallback(() => {
    const current = heldRef.current;
    if (current.length === 0) return;
    for (const midi of current) engineRef.current?.noteOff(midi);
    heldRef.current = [];
    setHeld([]);
  }, []);

  const framePitchInView = useCallback(
    (midi: number) => {
      const current = windowStartRef.current;
      if (midi >= current && midi < current + windowRowsRef.current) return;
      const centered = clampWindowStart(midi - Math.floor(windowRowsRef.current / 2));
      windowStartRef.current = centered;
      releaseHeldOutsideWindow(centered);
      setWindowStart(centered);
    },
    [releaseHeldOutsideWindow],
  );

  const spansEqual = (a: readonly PatternNote[], b: readonly PatternNote[]): boolean =>
    a.length === b.length &&
    a.every(
      (n, i) => n.pitch === b[i].pitch && n.step === b[i].step && n.length === b[i].length,
    );

  const syncTakeIntoPattern = useCallback(
    (completed: readonly PatternNote[], activeSpans: readonly PatternNote[]) => {
      const allLive = overlayNotes(completed, activeSpans);
      if (allLive.length === 0 && !takeUndoPushedRef.current) return;
      takeUndoPushedRef.current = true;
      const merged = overlayNotes(takeBasePatternRef.current, allLive);
      commitPattern(merged, `take:${takeIdRef.current}`);
    },
    [commitPattern],
  );

  const handleLiveNoteStart = useCallback(
    (midi: number, startMs: number) => {
      const now = Date.now();
      const totalElapsedSteps = advanceRecordingPhase(now);
      const stepMs = stepDurationMs(bpmRef.current, resolutionRef.current);
      const ageMs = Math.max(0, now - recordingPhaseRef.current.listenStartMs - startMs);
      const rawStartStep = totalElapsedSteps - ageMs / stepMs;
      activeNotePhaseRef.current = { midi, startMs, rawStartStep };
      const spans = splitLoopSpan(midi, Math.round(rawStartStep), 1, stepsRef.current);
      liveActiveSpansRef.current = spans;
      framePitchInView(spans[0].pitch);
      setLiveNotes(spans);
      syncTakeIntoPattern(liveCompletedRef.current, spans);
    },
    [advanceRecordingPhase, framePitchInView, syncTakeIntoPattern],
  );

  const handleLiveNoteProgress = useCallback(
    (midi: number, _startMs: number, _endMs: number) => {
      const totalElapsedSteps = advanceRecordingPhase(Date.now());
      const active = activeNotePhaseRef.current;
      const rawStartStep =
        active && active.midi === midi ? active.rawStartStep : totalElapsedSteps;
      const rawLength = Math.max(1, Math.round(totalElapsedSteps - rawStartStep));
      const spans = splitLoopSpan(midi, Math.round(rawStartStep), rawLength, stepsRef.current);
      if (spansEqual(liveActiveSpansRef.current, spans)) return;
      liveActiveSpansRef.current = spans;
      setLiveNotes(spans);
      syncTakeIntoPattern(liveCompletedRef.current, spans);
    },
    [advanceRecordingPhase, syncTakeIntoPattern],
  );

  const handleLiveNoteEnd = useCallback(
    (midi: number, startMs: number, endMs: number) => {
      const totalElapsedSteps = advanceRecordingPhase(Date.now());
      const active = activeNotePhaseRef.current;
      const rawStartStep =
        active && active.midi === midi
          ? active.rawStartStep
          : listenStartStepRef.current +
            startMs / stepDurationMs(bpmRef.current, resolutionRef.current);
      activeNotePhaseRef.current = null;
      liveActiveSpansRef.current = [];
      setLiveNotes([]);
      if (endMs - startMs >= 25) {
        const rawLength = Math.max(1, Math.round(totalElapsedSteps - rawStartStep));
        const spans = splitLoopSpan(midi, Math.round(rawStartStep), rawLength, stepsRef.current);
        liveCompletedRef.current = overlayNotes(liveCompletedRef.current, spans);
      }
      syncTakeIntoPattern(liveCompletedRef.current, []);
    },
    [advanceRecordingPhase, syncTakeIntoPattern],
  );

  /**
   * Armed audio→midi: called once per playback step. A sustained detected
   * pitch extends the note it started; silence closes it; a new pitch starts
   * a new note. Cells already holding a note are left untouched — the mic
   * never overwrites what the player placed.
   */
  const transcribeStep = useCallback(
    (step: number) => {
      const stepsNow = Math.max(1, stepsRef.current);
      const pitch = activePitchRef.current;
      const active = armActiveRef.current;

      if (pitch === null || !Number.isFinite(pitch) || step < 0 || step >= stepsNow) {
        armActiveRef.current = null;
        setLiveNotes((current) => (current.length > 0 ? [] : current));
        return;
      }

      if (active && active.pitch === pitch && active.step + active.length === step) {
        const nextLength = active.length + 1;
        if (active.step + nextLength > stepsNow) {
          armActiveRef.current = null;
          setLiveNotes((current) => (current.length > 0 ? [] : current));
          return;
        }
        armActiveRef.current = { ...active, length: nextLength };
        commitPattern(
          (notes) => resizeNote(notes, active.pitch, active.step, nextLength, stepsNow),
          `take:arm:${armSessionRef.current}`,
        );
        setLiveNotes([{ pitch: active.pitch, step: active.step, length: nextLength }]);
        return;
      }

      const start = Math.min(stepsNow - 1, Math.max(0, Math.round(step)));
      if (findNoteAt(patternRef.current, pitch, start)) {
        armActiveRef.current = null;
        setLiveNotes((current) => (current.length > 0 ? [] : current));
        return;
      }
      const span: PatternNote = { pitch, step: start, length: 1 };
      armActiveRef.current = span;
      commitPattern((notes) => addNote(notes, pitch, start, 1, stepsNow), `take:arm:${armSessionRef.current}`);
      setLiveNotes([span]);
    },
    [commitPattern],
  );

  const analysis = useAudioAnalysis({
    micMonitor,
    bpmArm,
    listening,
    onBpmDetected: (detected: number) => {
      const next = clampBpm(detected);
      bpmRef.current = next;
      setBpmState(next);
    },
    onNoteStart: handleLiveNoteStart,
    onNoteProgress: handleLiveNoteProgress,
    onNoteEnd: handleLiveNoteEnd,
    onPermissionAlreadyGranted: () => {
      setMicMonitor(true);
    },
  });

  const engine = useCallback((): AudioEngine => {
    if (!engineRef.current) engineRef.current = createAudioEngine();
    void engineRef.current.unlock();
    return engineRef.current;
  }, []);

  const applySettings = useCallback((audio: AudioEngine): void => {
    audio.setInstrument(instrumentRef.current);
    audio.setReverb(reverbOnRef.current ? reverbRef.current : 0);
    audio.setAttack(globalAttackRef.current);
    audio.setDelay(globalDelayRef.current);
    audio.setVolume(globalVolumeRef.current);
  }, []);

  useEffect(() => {
    patternRef.current = pattern;
  }, [pattern]);

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  useEffect(() => {
    chordTreeOpenRef.current = chordTreeOpen;
  }, [chordTreeOpen]);

  useEffect(() => {
    variationNotesRef.current = variationNotes;
  }, [variationNotes]);

  useEffect(() => {
    viewStartRef.current = viewStart;
  }, [viewStart]);

  useEffect(() => {
    bpmRef.current = bpm;
  }, [bpm]);

  useEffect(() => {
    cursorRef.current = cursor;
  }, [cursor]);

  useEffect(() => {
    instrumentRef.current = instrument;
  }, [instrument]);

  useEffect(() => {
    reverbRef.current = reverb;
  }, [reverb]);

  useEffect(() => {
    reverbOnRef.current = reverbOn;
  }, [reverbOn]);

  useEffect(() => {
    globalAttackRef.current = globalAttack;
  }, [globalAttack]);

  useEffect(() => {
    globalDelayRef.current = globalDelay;
  }, [globalDelay]);

  useEffect(() => {
    globalVolumeRef.current = globalVolume;
  }, [globalVolume]);

  useEffect(() => {
    windowStartRef.current = windowStart;
  }, [windowStart]);

  useEffect(() => {
    heldRef.current = held;
  }, [held]);

  useEffect(() => {
    listeningRef.current = listening;
  }, [listening]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  // Auto-scroll the staff view whenever a live detected voice pitch falls off-grid.
  useEffect(() => {
    activePitchRef.current = analysis.activePitch;
    if (analysis.activePitch !== null) {
      framePitchInView(analysis.activePitch);
    }
  }, [analysis.activePitch, framePitchInView]);

  useEffect(() => {
    const prev = analysisStateRef.current;
    analysisStateRef.current = analysis.state;
    if (!listening) return;

    if (analysis.state === "active" && prev !== "active") {
      const now = Date.now();
      recordingPhaseRef.current = {
        startStep: 0,
        elapsedSteps: 0,
        lastAt: now,
        listenStartMs: now,
      };
      if (runningRef.current) {
        stepRef.current = 0;
        loopStepAnchorRef.current = { step: 0, at: now };
      } else {
        cursorRef.current = 0;
        setCursor(0);
      }
      setTimeline(0);
      return;
    }

    if (analysis.state === "denied" || analysis.state === "unsupported") {
      listeningRef.current = false;
      setListening(false);
      setTransposing(false);
      setMicMonitor(false);
      setMarqueeOverride({ text: "microphone blocked · allow mic access", phase: "info" });
      activeNotePhaseRef.current = null;
      liveActiveSpansRef.current = [];
      liveCompletedRef.current = [];
      setLiveNotes([]);
      if (!runningRef.current && !pausedRef.current) {
        setFullEnvelope(false);
        cursorRef.current = null;
        setCursor(null);
        setTimeline(null);
      }
    }
  }, [analysis.state, listening]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.addEventListener) return;
    const onBlur = (): void => releaseAllHeld();
    const onVisibility = (): void => {
      if (typeof document !== "undefined" && document.hidden) releaseAllHeld();
    };
    window.addEventListener("blur", onBlur);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }
    return () => {
      window.removeEventListener("blur", onBlur);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }, [releaseAllHeld]);

  useEffect(() => {
    resolutionRef.current = resolution;
  }, [resolution]);

  useEffect(() => {
    loopBeatsRef.current = loopBeats;
    soloOriginalRef.current = soloOriginal;
    soloTreeRef.current = soloTree;
    windowRowsRef.current = windowRows;
    metronomeRef.current = metronomeOn;
    armedRef.current = armed;
  }, [armed, loopBeats, metronomeOn, soloOriginal, soloTree, windowRows]);

  useEffect(() => {
    stepsRef.current = steps;
    visibleRef.current = visible;
    setViewStartState((current) => clampStep(current, steps));
  }, [steps, visible]);

  useEffect(() => {
    void loadLoops().then(setLoops);
  }, []);

  useEffect(() => {
    const audio = engineRef.current;
    if (!audio) return;
    audio.setInstrument(instrument);
    audio.setReverb(reverbOn ? reverb : 0);
    audio.setAttack(globalAttack);
    audio.setDelay(globalDelay);
    audio.setVolume(globalVolume);
  }, [globalAttack, globalDelay, globalVolume, instrument, reverb, reverbOn]);

  useEffect(() => {
    if (!listening && !running) {
      if (!pausedRef.current && pausedTimelineRef.current === null) {
        setTimeline(null);
      }
      return;
    }

    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = (): void => {
      const now = Date.now();
      const stepMs = stepDurationMs(bpmRef.current, resolutionRef.current);
      const safeSteps = Math.max(1, stepsRef.current);

      if (runningRef.current) {
        const anchor = loopStepAnchorRef.current;
        const frac = Math.min(0.999, Math.max(0, (now - anchor.at) / stepMs));
        const exact = (anchor.step + frac) % safeSteps;
        if (listeningRef.current && analysisStateRef.current === "active") {
          advanceRecordingPhase(now);
        }
        setTimeline(exact);
      } else if (listeningRef.current && analysisStateRef.current !== "active") {
        recordingPhaseRef.current.lastAt = now;
        setTimeline(0);
        if (cursorRef.current !== 0) {
          cursorRef.current = 0;
          setCursor(0);
        }
      } else if (listeningRef.current) {
        const total = advanceRecordingPhase(now);
        const exact = ((total % safeSteps) + safeSteps) % safeSteps;
        const whole = Math.floor(exact);
        setTimeline(exact);
        if (cursorRef.current !== whole) {
          cursorRef.current = whole;
          setCursor(whole);
        }
      }

      timer = setTimeout(tick, 24);
    };

    tick();
    return () => {
      if (timer) clearTimeout(timer);
      if (!runningRef.current && !listeningRef.current && !pausedRef.current) {
        cursorRef.current = null;
        setCursor(null);
      }
    };
  }, [advanceRecordingPhase, listening, running]);

  useEffect(() => {
    if (cursor === null) return;
    setViewStartState((current) => alignViewStart(cursor, current, visible, steps));
  }, [cursor, steps, visible]);

  const addSounding = useCallback((pitch: number) => {
    const counts = soundingCounts.current;
    counts.set(pitch, (counts.get(pitch) ?? 0) + 1);
    setSounding([...counts.keys()]);
  }, []);

  const removeSounding = useCallback((pitch: number) => {
    const counts = soundingCounts.current;
    const next = (counts.get(pitch) ?? 0) - 1;
    if (next <= 0) counts.delete(pitch);
    else counts.set(pitch, next);
    setSounding([...counts.keys()]);
  }, []);

  const clearReleaseTimers = useCallback(() => {
    for (const timer of releaseTimers.current) clearTimeout(timer);
    releaseTimers.current = [];
  }, []);

  /**
   * Finalize an active listening take:
   * Immediately signals `"transposing.."` to the marquee while the audio-to-MIDI
   * quantization & grid population finishes, then emits the completion signal
   * `"done.  want the chordtree?"`.
   */
  const finalizeListeningTake = useCallback(() => {
    if (!listeningRef.current) return;
    listeningRef.current = false;
    setListening(false);
    setTransposing(true);
    setMarqueeOverride({ text: "transposing..", phase: "transposing" });

    if (transposeTimerRef.current) {
      clearTimeout(transposeTimerRef.current);
      transposeTimerRef.current = null;
    }

    const { performed } = analysis.finishListening();
    const activeBpm = bpmRef.current;
    const res = resolutionRef.current;
    const phaseCaptured = overlayNotes(liveCompletedRef.current, liveActiveSpansRef.current);
    const listenStart = listenStartStepRef.current;
    const currentSteps = stepsRef.current;
    const base = takeUndoPushedRef.current ? takeBasePatternRef.current : patternRef.current;
    const currentTakeId = takeIdRef.current;

    liveCompletedRef.current = [];
    liveActiveSpansRef.current = [];
    activeNotePhaseRef.current = null;
    setLiveNotes([]);

    // Run audio-to-MIDI quantization & grid commit on next frame and emit completion signal
    transposeTimerRef.current = setTimeout(() => {
      transposeTimerRef.current = null;
      const additions =
        phaseCaptured.length > 0
          ? phaseCaptured
          : quantizePerformance(performed, activeBpm, res, currentSteps, listenStart);

      const merged = additions.length > 0 ? overlayNotes(base, additions) : patternRef.current;
      if (additions.length > 0) {
        commitPattern(merged, `take:${currentTakeId}`);
      }
      takeUndoPushedRef.current = false;
      setAnalysisSummary(merged.length > 0 ? summarizePerformance(merged, activeBpm, res) : null);
      setTransposing(false);
      setMarqueeOverride(
        merged.length > 0
          ? { text: "done.  want the chordtree?", phase: "done" }
          : { text: DEFAULT_MARQUEE_CTA, phase: "cta" },
      );
    }, 180);
  }, [analysis, commitPattern]);

  const currentExactTimeline = useCallback((): number => {
    const now = Date.now();
    const safeSteps = Math.max(1, stepsRef.current);
    const stepMs = stepDurationMs(bpmRef.current, resolutionRef.current);
    if (runningRef.current) {
      const anchor = loopStepAnchorRef.current;
      const frac = Math.min(0.999, Math.max(0, (now - anchor.at) / stepMs));
      return (anchor.step + frac) % safeSteps;
    }
    if (listeningRef.current) {
      if (analysisStateRef.current !== "active") return 0;
      const total = advanceRecordingPhase(now);
      return ((total % safeSteps) + safeSteps) % safeSteps;
    }
    if (pausedTimelineRef.current !== null) return pausedTimelineRef.current;
    return 0;
  }, [advanceRecordingPhase]);

  const stopLoop = useCallback(() => {
    runningRef.current = false;
    pausedRef.current = false;
    pausedTimelineRef.current = null;
    setPaused(false);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (transposeTimerRef.current) {
      clearTimeout(transposeTimerRef.current);
      transposeTimerRef.current = null;
    }
    clearReleaseTimers();
    soundingCounts.current.clear();
    setSounding([]);
    if (listeningRef.current) {
      const resumeStep = cursorRef.current ?? 0;
      recordingPhaseRef.current.startStep = resumeStep;
      recordingPhaseRef.current.elapsedSteps = 0;
      recordingPhaseRef.current.lastAt = Date.now();
    } else {
      setCursor(null);
      setTimeline(null);
      cursorRef.current = null;
    }
    setRunning(false);
    if (!listeningRef.current) {
      setFullEnvelope(false);
    }
    engineRef.current?.releaseAll();
  }, [clearReleaseTimers]);

  const triggerStep = useCallback(
    (step: number) => {
      const audio = engine();
      applySettings(audio);
      const duration = stepDurationMs(bpmRef.current, resolutionRef.current);

      // metronome: click on every beat, accented where a bar starts
      if (metronomeRef.current) {
        const stepsPerBeat = 4 * resolutionRef.current;
        if (step % stepsPerBeat === 0) {
          audio.click(step % (stepsPerBeat * 4) === 0);
        }
      }

      // chordtree audition: both sets play until one side is soloed
      const treeAudible = chordTreeOpenRef.current && variationNotesRef.current.length > 0;
      const anySolo = soloOriginalRef.current || soloTreeRef.current;
      const playOriginal = !anySolo || soloOriginalRef.current;
      const playTree = treeAudible && (!anySolo || soloTreeRef.current);
      const sources: PatternNote[][] = [];
      if (playOriginal) sources.push(patternRef.current);
      if (playTree) sources.push(variationNotesRef.current);
      for (const source of sources) {
        for (const note of notesStartingAt(source, step)) {
          audio.noteOn(note.pitch, 0.85, {
            attack: note.attack ?? globalAttackRef.current,
            delay: note.delay ?? globalDelayRef.current,
            volume: note.volume ?? globalVolumeRef.current,
          });
          addSounding(note.pitch);
          const timer = setTimeout(() => {
            audio.noteOff(note.pitch);
            removeSounding(note.pitch);
          }, Math.max(60, note.length * duration * 0.92));
          releaseTimers.current.push(timer);
        }
      }

      if (armedRef.current) transcribeStep(step);
    },
    [addSounding, applySettings, engine, removeSounding, transcribeStep],
  );

  const startLoop = useCallback(
    (fromExactStep?: number) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      clearReleaseTimers();
      soundingCounts.current.clear();
      setSounding([]);

      if (listeningRef.current) {
        finalizeListeningTake();
      }

      const audio = engine();
      applySettings(audio);

      const safeSteps = Math.max(1, stepsRef.current);
      const rawStart =
        fromExactStep !== undefined
          ? fromExactStep
          : pausedTimelineRef.current !== null
            ? pausedTimelineRef.current
            : 0;
      const startExact = ((rawStart % safeSteps) + safeSteps) % safeSteps;

      pausedRef.current = false;
      pausedTimelineRef.current = null;
      setPaused(false);
      setMarqueeOverride(null);

      runningRef.current = true;
      setFullEnvelope(true);
      setCustomVisible(null);
      setZoomState(1);
      setViewStartState(0);
      viewStartRef.current = 0;
      visibleRef.current = safeSteps;
      setRunning(true);

      const wholeStep = clampStep(Math.floor(startExact), safeSteps);
      const frac = startExact - Math.floor(startExact);
      const now = Date.now();
      const stepMs = stepDurationMs(bpmRef.current, resolutionRef.current);
      let nextAt = now;

      const tick = (): void => {
        if (!runningRef.current) return;
        const step = stepRef.current;
        loopStepAnchorRef.current = { step, at: Date.now() };
        triggerStep(step);
        setCursor(step);
        cursorRef.current = step;
        stepRef.current = (step + 1) % Math.max(1, stepsRef.current);
        nextAt += stepDurationMs(bpmRef.current, resolutionRef.current);
        const delay = Math.max(0, nextAt - Date.now());
        timerRef.current = setTimeout(tick, delay);
      };

      if (frac > 0.05) {
        loopStepAnchorRef.current = { step: wholeStep, at: now - frac * stepMs };
        cursorRef.current = wholeStep;
        setCursor(wholeStep);
        setTimeline(startExact);
        stepRef.current = (wholeStep + 1) % safeSteps;
        const remainingMs = Math.max(0, (1 - frac) * stepMs);
        nextAt = now + remainingMs;
        timerRef.current = setTimeout(tick, remainingMs);
      } else {
        stepRef.current = wholeStep;
        setTimeline(wholeStep);
        tick();
      }
    },
    [applySettings, clearReleaseTimers, engine, finalizeListeningTake, triggerStep],
  );

  const pauseLoop = useCallback(() => {
    if (runningRef.current || listeningRef.current) {
      const wasListening = listeningRef.current;
      const exact = currentExactTimeline();
      const whole = clampStep(Math.floor(exact), Math.max(1, stepsRef.current));

      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      clearReleaseTimers();
      soundingCounts.current.clear();
      setSounding([]);
      engineRef.current?.releaseAll();

      if (wasListening) {
        finalizeListeningTake();
      } else {
        setMarqueeOverride({ text: "paused.", phase: "paused" });
      }

      runningRef.current = false;
      pausedRef.current = true;
      pausedTimelineRef.current = exact;
      cursorRef.current = whole;
      setRunning(false);
      setPaused(true);
      setCursor(whole);
      setTimeline(exact);
      return;
    }

    if (pausedRef.current && pausedTimelineRef.current !== null) {
      startLoop(pausedTimelineRef.current);
    }
  }, [clearReleaseTimers, currentExactTimeline, finalizeListeningTake, startLoop]);

  const playLoop = useCallback(() => {
    if (listeningRef.current) {
      finalizeListeningTake();
      startLoop(0);
      return;
    }
    if (pausedRef.current && pausedTimelineRef.current !== null) {
      startLoop(pausedTimelineRef.current);
      return;
    }
    if (runningRef.current) {
      engineRef.current?.releaseAll();
      runningRef.current = false;
      startLoop(0);
      return;
    }
    startLoop(0);
  }, [finalizeListeningTake, startLoop]);

  const toggleLoop = useCallback(() => {
    if (runningRef.current || listeningRef.current) pauseLoop();
    else playLoop();
  }, [pauseLoop, playLoop]);

  useEffect(() => () => stopLoop(), [stopLoop]);

  const setMorph = useCallback(
    (value: number) => {
      const clamped = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
      if (clamped < 0.5 && heldRef.current.length > 0) {
        releaseAllHeld();
      }
      setMorphState(clamped);
    },
    [releaseAllHeld],
  );

  const setInstrument = useCallback((next: Instrument) => {
    setInstrumentState(next);
    engineRef.current?.setInstrument(next);
    setMarqueeOverride({ text: `voice · ${next}`, phase: "info" });
  }, []);

  const setReverb = useCallback((next: number) => {
    setReverbState(Math.min(1, Math.max(0, next)));
  }, []);

  const toggleReverb = useCallback(() => {
    setReverbOn((current) => {
      const next = !current;
      engineRef.current?.setReverb(next ? reverbRef.current : 0);
      return next;
    });
  }, []);

  /**
   * Attack effector knob:
   * - If notes are selected: edits ONLY the selected group's attack expression.
   * - If no notes are selected: updates set-wide global attack and shifts the
   *   entire set of notes' attack expressions proportionally.
   */
  const setAttack = useCallback(
    (next: number) => {
      const clamped = clamp01(next);
      const sel = selectedRef.current;
      if (sel.length > 0) {
        const keys = new Set(sel.map(noteKey));
        commitPattern(
          (notes) =>
            notes.map((n) => (keys.has(noteKey(n)) ? { ...n, attack: clamped } : n)),
          "expr:attack",
        );
        const updatedSel = sel.map((n) => ({ ...n, attack: clamped }));
        selectedRef.current = updatedSel;
        setSelected(updatedSel);
        setMarqueeOverride({
          text: `${sel.length} selected · attack ${attackLabel(clamped)}`,
          phase: "matrix",
        });
        return;
      }

      const delta = clamped - globalAttackRef.current;
      if (Math.abs(delta) < 1e-6) return;
      pushHistoryIfNeeded("global:attack");
      globalAttackRef.current = clamped;
      setGlobalAttack(clamped);
      engineRef.current?.setAttack(clamped);
      if (patternRef.current.some((n) => n.attack !== undefined)) {
        const nextNotes = patternRef.current.map((n) =>
          n.attack !== undefined ? { ...n, attack: clamp01(n.attack + delta) } : n,
        );
        patternRef.current = nextNotes;
        setPatternState(nextNotes);
      }
      setMarqueeOverride({ text: `set attack · ${attackLabel(clamped)}`, phase: "info" });
    },
    [commitPattern, pushHistoryIfNeeded],
  );

  /**
   * Delay effector knob:
   * - If notes are selected: edits ONLY the selected group's delay expression.
   * - If no notes are selected: updates set-wide global delay and shifts the
   *   entire set of notes' delay expressions proportionally.
   */
  const setDelay = useCallback(
    (next: number) => {
      const clamped = clamp01(next);
      const sel = selectedRef.current;
      if (sel.length > 0) {
        const keys = new Set(sel.map(noteKey));
        commitPattern(
          (notes) =>
            notes.map((n) => (keys.has(noteKey(n)) ? { ...n, delay: clamped } : n)),
          "expr:delay",
        );
        const updatedSel = sel.map((n) => ({ ...n, delay: clamped }));
        selectedRef.current = updatedSel;
        setSelected(updatedSel);
        setMarqueeOverride({
          text: `${sel.length} selected · delay ${delayLabel(clamped)}`,
          phase: "matrix",
        });
        return;
      }

      const delta = clamped - globalDelayRef.current;
      if (Math.abs(delta) < 1e-6) return;
      pushHistoryIfNeeded("global:delay");
      globalDelayRef.current = clamped;
      setGlobalDelay(clamped);
      engineRef.current?.setDelay(clamped);
      if (patternRef.current.some((n) => n.delay !== undefined)) {
        const nextNotes = patternRef.current.map((n) =>
          n.delay !== undefined ? { ...n, delay: clamp01(n.delay + delta) } : n,
        );
        patternRef.current = nextNotes;
        setPatternState(nextNotes);
      }
      setMarqueeOverride({ text: `set delay · ${delayLabel(clamped)}`, phase: "info" });
    },
    [commitPattern, pushHistoryIfNeeded],
  );

  /**
   * Volume effector knob:
   * - If notes are selected: edits ONLY the selected group's volume expression.
   * - If no notes are selected: updates set-wide global volume and shifts the
   *   entire set of notes' volume expressions proportionally.
   */
  const setVolume = useCallback(
    (next: number) => {
      const clamped = clamp01(next);
      const pct = `${Math.round(clamped * 100)}%`;
      const sel = selectedRef.current;
      if (sel.length > 0) {
        const keys = new Set(sel.map(noteKey));
        commitPattern(
          (notes) =>
            notes.map((n) => (keys.has(noteKey(n)) ? { ...n, volume: clamped } : n)),
          "expr:volume",
        );
        const updatedSel = sel.map((n) => ({ ...n, volume: clamped }));
        selectedRef.current = updatedSel;
        setSelected(updatedSel);
        setMarqueeOverride({
          text: `${sel.length} selected · volume ${pct}`,
          phase: "matrix",
        });
        return;
      }

      const delta = clamped - globalVolumeRef.current;
      if (Math.abs(delta) < 1e-6) return;
      pushHistoryIfNeeded("global:volume");
      globalVolumeRef.current = clamped;
      setGlobalVolume(clamped);
      engineRef.current?.setVolume(clamped);
      if (patternRef.current.some((n) => n.volume !== undefined)) {
        const nextNotes = patternRef.current.map((n) =>
          n.volume !== undefined ? { ...n, volume: clamp01(n.volume + delta) } : n,
        );
        patternRef.current = nextNotes;
        setPatternState(nextNotes);
      }
      setMarqueeOverride({ text: `set volume · ${pct}`, phase: "info" });
    },
    [commitPattern, pushHistoryIfNeeded],
  );

  const setResolution = useCallback(
    (next: Resolution) => {
      if (!RESOLUTIONS.includes(next)) return;
      const prev = resolutionRef.current;
      if (prev === next) return;
      const factor = next / prev;
      const nextSteps = totalStepsFor(loopBeatsRef.current, next);

      if (listeningRef.current) {
        advanceRecordingPhase(Date.now());
        recordingPhaseRef.current.startStep *= factor;
        recordingPhaseRef.current.elapsedSteps *= factor;
        listenStartStepRef.current = wrapStep(
          Math.round(listenStartStepRef.current * factor),
          nextSteps,
        );
        if (activeNotePhaseRef.current) {
          activeNotePhaseRef.current.rawStartStep *= factor;
        }
        takeBasePatternRef.current = rescalePattern(takeBasePatternRef.current, prev, next);
        liveCompletedRef.current = rescalePattern(liveCompletedRef.current, prev, next);
        liveActiveSpansRef.current = rescalePattern(liveActiveSpansRef.current, prev, next);
        setLiveNotes(liveActiveSpansRef.current);
      }

      if (pausedTimelineRef.current !== null) {
        pausedTimelineRef.current = Math.min(nextSteps - 0.001, pausedTimelineRef.current * factor);
        setTimeline(pausedTimelineRef.current);
      }

      stepRef.current = clampStep(Math.round(stepRef.current * factor), nextSteps);
      loopStepAnchorRef.current = {
        step: clampStep(Math.round(loopStepAnchorRef.current.step * factor), nextSteps),
        at: loopStepAnchorRef.current.at,
      };
      if (cursorRef.current !== null) {
        const scaledCursor = clampStep(Math.round(cursorRef.current * factor), nextSteps);
        cursorRef.current = scaledCursor;
        setCursor(scaledCursor);
      }

      resolutionRef.current = next;
      stepsRef.current = nextSteps;
      if (runningRef.current) {
        visibleRef.current = nextSteps;
      } else {
        setFullEnvelope(false);
        setCustomVisible(null);
        setZoomState(1);
        visibleRef.current = Math.min(VISIBLE_COLUMNS, visibleSteps(nextSteps, 1));
      }
      setResolutionState(next);
      setViewStartState((current) =>
        runningRef.current
          ? 0
          : Math.min(
              Math.max(0, Math.round(current * factor)),
              Math.max(0, nextSteps - Math.min(VISIBLE_COLUMNS, nextSteps)),
            ),
      );
      commitPattern((current) => rescalePattern(current, prev, next));
      selectedRef.current = [];
      setSelected([]);
      const label = next === 1 ? "1/16" : next === 2 ? "1/32" : "1/64";
      setMarqueeOverride({ text: `grid · ${label} division`, phase: "info" });
    },
    [advanceRecordingPhase, commitPattern, fullEnvelope],
  );

  /**
   * Loop length (4 / 8 / 16 / 32 beats): resizes the compositional grid and
   * the loop itself. Notes that fall outside the shorter loop are dropped and
   * every remaining length is clamped to what still fits — one undo step.
   */
  const setLoopBeats = useCallback(
    (beats: LoopBeats) => {
      if (!LOOP_BEATS.includes(beats) || beats === loopBeatsRef.current) return;
      const nextSteps = totalStepsFor(beats, resolutionRef.current);

      stepRef.current = clampStep(stepRef.current, nextSteps);
      loopStepAnchorRef.current = {
        step: clampStep(loopStepAnchorRef.current.step, nextSteps),
        at: loopStepAnchorRef.current.at,
      };
      if (cursorRef.current !== null) {
        const clampedCursor = clampStep(cursorRef.current, nextSteps);
        cursorRef.current = clampedCursor;
        setCursor(clampedCursor);
      }
      if (pausedTimelineRef.current !== null) {
        const clampedPaused = Math.min(pausedTimelineRef.current, Math.max(0, nextSteps - 0.001));
        pausedTimelineRef.current = clampedPaused;
        setTimeline(clampedPaused);
      }
      armActiveRef.current = null;
      setLiveNotes((current) => (current.length > 0 ? [] : current));

      commitPattern(
        (current) =>
          current
            .filter((note) => note.step < nextSteps)
            .map((note) => ({ ...note, length: clampLength(note.length, note.step, nextSteps) })),
        "loop-beats",
      );

      stepsRef.current = nextSteps;
      loopBeatsRef.current = beats;
      setLoopBeatsState(beats);

      selectedRef.current = [];
      setSelected([]);
      setMarqueeOverride({ text: `loop · ${beats} beats`, phase: "info" });
    },
    [commitPattern],
  );

  const setSoloOriginal = useCallback((solo: boolean) => {
    soloOriginalRef.current = solo;
    setSoloOriginalState(solo);
    setMarqueeOverride({ text: soloText(soloOriginalRef.current, soloTreeRef.current), phase: "info" });
  }, []);

  const setSoloTree = useCallback((solo: boolean) => {
    soloTreeRef.current = solo;
    setSoloTreeState(solo);
    setMarqueeOverride({ text: soloText(soloOriginalRef.current, soloTreeRef.current), phase: "info" });
  }, []);

  /** The frame tells the hook how many pitch rows it shows, so drags stay inside them. */
  const setWindowRows = useCallback((rows: number) => {
    const safe = Number.isFinite(rows) ? Math.max(WINDOW_COLUMNS, Math.round(rows)) : WINDOW_COLUMNS;
    if (safe === windowRowsRef.current) return;
    windowRowsRef.current = safe;
    setWindowRowsState(safe);
  }, []);

  const toggleMetronome = useCallback(() => {
    const next = !metronomeRef.current;
    metronomeRef.current = next;
    setMetronomeOn(next);
    setMarqueeOverride({
      text: next ? "metronome on · click every beat" : "metronome off",
      phase: "info",
    });
  }, []);

  const reorientFullTimeline = useCallback(() => {
    const safeSteps = Math.max(1, stepsRef.current);
    visibleRef.current = safeSteps;
    viewStartRef.current = 0;
    setFullEnvelope(true);
    setCustomVisible(null);
    setZoomState(1);
    setViewStartState(0);
  }, []);

  const seekTo = useCallback((rawStep: number) => {
    const safeSteps = Math.max(1, stepsRef.current);
    const exact = Math.min(safeSteps - 0.001, Math.max(0, Number.isFinite(rawStep) ? rawStep : 0));
    const whole = clampStep(Math.floor(exact), safeSteps);
    cursorRef.current = whole;
    setCursor(whole);
    setTimeline(exact);
    stepRef.current = whole;
    if (runningRef.current) {
      loopStepAnchorRef.current = { step: whole, at: Date.now() };
    } else {
      pausedRef.current = true;
      pausedTimelineRef.current = exact;
      setPaused(true);
    }
  }, []);

  const cycleResolution = useCallback(() => {
    const cur = resolutionRef.current;
    const idx = RESOLUTIONS.indexOf(cur);
    const next = RESOLUTIONS[(idx + 1) % RESOLUTIONS.length] ?? 1;
    setResolution(next);
  }, [setResolution]);

  const setZoom = useCallback((next: Zoom) => {
    if ([1, 2, 4, 8].includes(next)) {
      if (next > 1) setFullEnvelope(false);
      setZoomState(next);
    }
  }, []);

  const setViewStart = useCallback((next: number) => {
    const maxStart = Math.max(0, stepsRef.current - visibleRef.current);
    const clamped = Math.min(Math.max(0, Math.round(next)), maxStart);
    viewStartRef.current = clamped;
    setViewStartState(clamped);
  }, []);

  const zoomAt = useCallback((targetVisible: number, anchorRatio = 0.5) => {
    const safeSteps = Math.max(8, stepsRef.current);
    const nextVis = Math.min(safeSteps, Math.max(8, Math.round(targetVisible)));
    const ratio = Number.isFinite(anchorRatio) ? Math.min(1, Math.max(0, anchorRatio)) : 0.5;
    const prevVis = visibleRef.current;
    const anchorStep = viewStartRef.current + ratio * prevVis;
    const maxStart = Math.max(0, safeSteps - nextVis);
    const nextStart = Math.min(maxStart, Math.max(0, Math.round(anchorStep - ratio * nextVis)));

    visibleRef.current = nextVis;
    viewStartRef.current = nextStart;
    setFullEnvelope(nextVis >= safeSteps);
    setCustomVisible(nextVis >= safeSteps ? null : nextVis);
    setViewStartState(nextStart);
  }, []);

  const cancelTapToggle = useCallback(() => {
    if (!tapUndoArmedRef.current) return;
    tapUndoArmedRef.current = false;
    undo();
  }, [undo]);

  const panView = useCallback(
    (direction: -1 | 1) => {
      setViewStartState((current) => clampStep(current + direction * visible, steps));
    },
    [steps, visible],
  );

  const clearSelection = useCallback(() => {
    if (selectedRef.current.length === 0) return;
    selectedRef.current = [];
    setSelected([]);
    setMarqueeOverride((prev) => (prev?.phase === "matrix" ? null : prev));
  }, []);

  /**
   * Tap on empty grid space:
   * - If a note or group of notes is currently selected: unselects them cleanly
   *   (recalibrating the Attack/Delay/Volume knobs back to set-wide settings).
   * - Otherwise: spawns a note of one full beat-box worth (`stepsPerBeat`),
   *   snapped cleanly to the start of the tapped box!
   */
  const toggleCell = useCallback(
    (pitch: number, step: number) => {
      if (selectedRef.current.length > 0) {
        clearSelection();
        return;
      }

      setVariationIndexState(0);
      const current = patternRef.current;
      const spanning = findSpanningNote(current, pitch, step);
      if (spanning) {
        // a deliberate delete is never reverted by a later zoom gesture
        commitPattern(removeNote(current, spanning.pitch, spanning.step));
        tapUndoArmedRef.current = false;
        return;
      }

      const stepsPerBeat = stepsPerMeasure(resolutionRef.current) / 4;
      // When zoomed deep into sub-beat granularity (<= 2 beats across frame), spawn 1 sub-box;
      // otherwise spawn a full beat box snapped to its box left boundary!
      const boxSpan = visibleRef.current <= stepsPerBeat * 2 ? 1 : stepsPerBeat;
      const boxStart = clampStep(Math.floor(step / boxSpan) * boxSpan, stepsRef.current);
      const placed = addNote(current, pitch, boxStart, boxSpan, stepsRef.current);
      commitPattern(placed);
      tapUndoArmedRef.current = true;

      // Play a brief preview tone whenever a note is placed by tap or click.
      const audio = engine();
      applySettings(audio);
      audio.noteOn(pitch, 0.85, {
        attack: globalAttackRef.current,
        delay: globalDelayRef.current,
        volume: globalVolumeRef.current,
      });
      addSounding(pitch);
      const previewMs = Math.max(160, Math.min(480, boxSpan * stepDurationMs(bpmRef.current, resolutionRef.current) * 0.85));
      const previewTimer = setTimeout(() => {
        audio.noteOff(pitch);
        removeSounding(pitch);
      }, previewMs);
      releaseTimers.current.push(previewTimer);
    },
    [addSounding, applySettings, clearSelection, commitPattern, engine, removeSounding],
  );

  /**
   * Tap on an existing note block:
   * - If unselected (or part of a multi-note group): focuses this note for the effect matrix.
   * - If already the lone selected note: lifts/removes it cleanly.
   */
  const tapNoteBlock = useCallback(
    (note: PatternNote) => {
      const sel = selectedRef.current;
      if (sel.length === 1 && sel[0].pitch === note.pitch && sel[0].step === note.step) {
        commitPattern(removeNote(patternRef.current, note.pitch, note.step));
        selectedRef.current = [];
        setSelected([]);
        setMarqueeOverride((prev) => (prev?.phase === "matrix" ? null : prev));
        return;
      }
      const nextSel = [{ ...note }];
      selectedRef.current = nextSel;
      setSelected(nextSel);
      setMarqueeOverride({ text: "1 note selected · effect matrix", phase: "matrix" });
    },
    [commitPattern],
  );

  const selectNote = useCallback((note: PatternNote | null) => {
    const next = note ? [{ ...note }] : [];
    selectedRef.current = next;
    setSelected(next);
    if (next.length > 0) {
      setMarqueeOverride({ text: "1 note selected · effect matrix", phase: "matrix" });
    } else {
      setMarqueeOverride((prev) => (prev?.phase === "matrix" ? null : prev));
    }
  }, []);

  const selectNotes = useCallback((notes: PatternNote[]) => {
    const next = notes.map((note) => ({ ...note }));
    selectedRef.current = next;
    setSelected(next);
    if (next.length > 0) {
      setMarqueeOverride({
        text: `${next.length} ${next.length === 1 ? "note" : "notes"} selected · effect matrix`,
        phase: "matrix",
      });
    } else {
      setMarqueeOverride((prev) => (prev?.phase === "matrix" ? null : prev));
    }
  }, []);

  /**
   * Focus a note for a length edit without breaking the group it belongs to:
   * a resize handle calls this before dragging, and collapsing the selection
   * here is what used to stop group resizes from reaching the other notes.
   */
  const focusNoteForEdit = useCallback((note: PatternNote) => {
    const current = selectedRef.current;
    if (current.some((hit) => hit.pitch === note.pitch && hit.step === note.step)) return;
    const next = [{ ...note }];
    selectedRef.current = next;
    setSelected(next);
    setMarqueeOverride({ text: "1 note selected · effect matrix", phase: "matrix" });
  }, []);

  const nudgeLength = useCallback(
    (delta: number) => {
      const sel = selectedRef.current;
      if (sel.length === 0) return;
      let next = patternRef.current;
      const updated = sel.map((note) => {
        const length = clampLength(note.length + delta, note.step, stepsRef.current);
        next = resizeNote(next, note.pitch, note.step, length, stepsRef.current);
        return { ...note, length };
      });
      commitPattern(next, "nudge");
      selectedRef.current = updated;
      setSelected(updated);
    },
    [commitPattern],
  );

  const resizeNoteAt = useCallback(
    (pitch: number, step: number, length: number) => {
      const existing = findNoteAt(patternRef.current, pitch, step);
      if (!existing) return;
      const clamped = clampLength(length, step, stepsRef.current);
      const sel = selectedRef.current;
      const resizingSelected = sel.some((n) => n.pitch === pitch && n.step === step);

      if (resizingSelected && sel.length > 1) {
        const delta = clamped - existing.length;
        if (delta === 0) return;
        let next = patternRef.current;
        const updatedSel = sel.map((note) => {
          const current = findNoteAt(next, note.pitch, note.step) ?? note;
          const nextLen = clampLength(current.length + delta, current.step, stepsRef.current);
          next = resizeNote(next, current.pitch, current.step, nextLen, stepsRef.current);
          return { ...current, length: nextLen };
        });
        commitPattern(next, `resize:group:${pitch}:${step}`);
        selectedRef.current = updatedSel;
        setSelected(updatedSel);
        return;
      }

      commitPattern(
        (notes) => resizeNote(notes, pitch, step, clamped, stepsRef.current),
        `resize:${pitch}:${step}`,
      );
      setSelected((current) => {
        const next = current.map((note) =>
          note.pitch === pitch && note.step === step ? { ...note, length: clamped } : note,
        );
        selectedRef.current = next;
        return next;
      });
    },
    [commitPattern],
  );

  const moveNoteAt = useCallback(
    (pitch: number, step: number, toPitch: number, toStep: number) => {
      const existing = findNoteAt(patternRef.current, pitch, step);
      if (!existing) return;
      const low = windowStart;
      const high = windowStart + windowRowsRef.current - 1;
      const targetPitch = Math.min(high, Math.max(low, Math.round(toPitch)));
      const targetStep = clampStep(toStep, stepsRef.current);
      const length = clampLength(existing.length, targetStep, stepsRef.current);

      const sel = selectedRef.current;
      const draggingSelected = sel.some((n) => n.pitch === pitch && n.step === step);
      if (draggingSelected && sel.length > 1) {
        const { pattern: movedPattern, moved } = moveNoteSet(
          patternRef.current,
          sel,
          targetPitch - pitch,
          targetStep - step,
          stepsRef.current,
          { low, high },
        );
        commitPattern(movedPattern, `move:${pitch}:${step}`);
        selectedRef.current = moved;
        setSelected(moved);
        return;
      }

      const updated = commitPattern(
        (notes) => moveNote(notes, pitch, step, targetPitch, targetStep, stepsRef.current),
        `move:${pitch}:${step}`,
      );
      const landed = findNoteAt(updated, targetPitch, targetStep) ?? {
        ...existing,
        pitch: targetPitch,
        step: targetStep,
        length,
      };
      if (draggingSelected) {
        selectedRef.current = [landed];
        setSelected([landed]);
      }
    },
    [commitPattern, windowStart],
  );

  const deleteSelected = useCallback(() => {
    const sel = selectedRef.current;
    if (sel.length === 0) return;
    let next = patternRef.current;
    for (const note of sel) next = removeNote(next, note.pitch, note.step);
    commitPattern(next);
    selectedRef.current = [];
    setSelected([]);
    setMarqueeOverride(null);
  }, [commitPattern]);

  const shiftWindow = useCallback(
    (octaves: number) => {
      if (!Number.isFinite(octaves) || octaves === 0) return;
      setWindowStart((current) => {
        const next = shiftWindowByOctaves(current, octaves);
        windowStartRef.current = next;
        releaseHeldOutsideWindow(next);
        return next;
      });
    },
    [releaseHeldOutsideWindow],
  );

  const scrollWindow = useCallback(
    (delta: number) => {
      if (!Number.isFinite(delta) || delta === 0) return;
      setWindowStart((current) => {
        const next = clampWindowStart(current + Math.round(delta));
        windowStartRef.current = next;
        releaseHeldOutsideWindow(next);
        return next;
      });
    },
    [releaseHeldOutsideWindow],
  );

  const setBpm = useCallback(
    (next: number) => {
      if (listeningRef.current) advanceRecordingPhase(Date.now());
      const clamped = clampBpm(next);
      bpmRef.current = clamped;
      setBpmState(clamped);
    },
    [advanceRecordingPhase],
  );

  const pressKey = useCallback(
    (midi: number) => {
      const audio = engine();
      applySettings(audio);
      audio.noteOn(midi, 0.9);
      setHeld((current) => (current.includes(midi) ? current : [...current, midi]));
    },
    [applySettings, engine],
  );

  const releaseKey = useCallback((midi: number) => {
    engineRef.current?.noteOff(midi);
    setHeld((current) => current.filter((note) => note !== midi));
  }, []);

  const toggleMicMonitor = useCallback(() => {
    analysis.primeCapture();
    if (listeningRef.current || bpmArm) {
      setMicMonitor(true);
      return;
    }
    setMicMonitor((current) => !current);
  }, [analysis, bpmArm]);

  const toggleBpmArm = useCallback(() => {
    analysis.primeCapture();
    setMicMonitor(true);
    setBpmArm((current) => !current);
  }, [analysis]);

  /**
   * Armed audio→midi (the ear): the mic stays live and every playback step
   * writes the detected pitch onto the grid until the ear is pressed again.
   */
  const toggleArm = useCallback(() => {
    analysis.primeCapture();
    setMicMonitor(true);
    const next = !armedRef.current;
    armedRef.current = next;
    armActiveRef.current = null;
    setLiveNotes((current) => (current.length > 0 ? [] : current));
    setArmed(next);
    if (next) {
      armSessionRef.current += 1;
      setMarqueeOverride({ text: "tap to see what you hear", phase: "armed" });
    } else {
      setMarqueeOverride(null);
    }
  }, [analysis]);

  const toggleListen = useCallback(() => {
    if (!listeningRef.current) {
      if (transposeTimerRef.current) {
        clearTimeout(transposeTimerRef.current);
        transposeTimerRef.current = null;
      }
      setTransposing(false);
      setMarqueeOverride(null);
      selectedRef.current = [];
      setSelected([]);

      analysis.primeCapture();
      setMicMonitor(true);

      if (runningRef.current) {
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        clearReleaseTimers();
        soundingCounts.current.clear();
        setSounding([]);
        runningRef.current = false;
        setRunning(false);
        engineRef.current?.releaseAll();
      }
      pausedRef.current = false;
      pausedTimelineRef.current = null;
      setPaused(false);

      setVariationIndexState(0);
      takeIdRef.current += 1;
      takeBasePatternRef.current = patternRef.current.map((n) => ({ ...n }));
      takeUndoPushedRef.current = false;
      liveCompletedRef.current = [];
      liveActiveSpansRef.current = [];
      activeNotePhaseRef.current = null;
      setLiveNotes([]);

      const now = Date.now();
      listenStartStepRef.current = 0;
      setFullEnvelope(true);
      setCustomVisible(null);
      setZoomState(1);
      setViewStartState(0);
      viewStartRef.current = 0;
      visibleRef.current = stepsRef.current;

      recordingPhaseRef.current = {
        startStep: 0,
        elapsedSteps: 0,
        lastAt: now,
        listenStartMs: now,
      };
      analysis.beginListening();
      cursorRef.current = 0;
      setCursor(0);
      setTimeline(0);
      listeningRef.current = true;
      setListening(true);
      return;
    }

    finalizeListeningTake();
    if (!runningRef.current && !pausedRef.current) {
      setFullEnvelope(false);
      cursorRef.current = null;
      setCursor(null);
      setTimeline(null);
    }
  }, [analysis, clearReleaseTimers, finalizeListeningTake]);

  const openChordTree = useCallback(() => {
    if (listeningRef.current) {
      finalizeListeningTake();
    }
    setVariationIndexState((cur) =>
      cur > 0 ? cur : patternRef.current.length > 0 ? 1 : 0,
    );
    setChordTreeOpen(true);
  }, [finalizeListeningTake]);

  const closeChordTree = useCallback(() => {
    setVariationIndexState(0);
    setChordTreeOpen(false);
  }, []);

  const chordCacheRef = useRef<{ key: string; result: ChordResult | null } | null>(null);
  const chord = useMemo(() => {
    const live = [...sounding, ...held];
    const pitches = live.length > 0 ? live : pattern.map((note) => note.pitch);
    const key = pitches.join(",");
    if (chordCacheRef.current && chordCacheRef.current.key === key) {
      return chordCacheRef.current.result;
    }
    const result = detectChord(pitches);
    chordCacheRef.current = { key, result };
    return result;
  }, [held, pattern, sounding]);

  const saveLoop = useCallback(async () => {
    if (listeningRef.current) {
      finalizeListeningTake();
    }
    const notesToSave = patternRef.current;
    if (notesToSave.length === 0) return;
    const named = detectChord(notesToSave.map((n) => n.pitch)) ?? {
      symbol: "loop",
      name: "unclassified",
    };
    const entry: SavedLoop = {
      id: makeId(),
      symbol: named.symbol,
      name: named.name,
      notes: notesToSave.map((note) => ({ ...note })),
      bpm: bpmRef.current,
      instrument: instrumentRef.current,
      attack: globalAttackRef.current,
      delay: globalDelayRef.current,
      volume: globalVolumeRef.current,
      createdAt: Date.now(),
    };
    const next = await persistLoop(entry);
    setLoops(next);
    setMarqueeOverride({ text: `saved · ${entry.symbol}`, phase: "info" });
  }, [finalizeListeningTake]);

  const loadLoop = useCallback(
    (id: string) => {
      const entry = loops.find((item) => item.id === id);
      if (!entry || entry.notes.length === 0) return;
      const notes = entry.notes.map((note) => ({ ...note }));
      const span = patternSpan(notes);
      const neededRes: Resolution = span > 128 ? 4 : span > 64 ? 2 : resolutionRef.current;
      if (neededRes !== resolutionRef.current) {
        const nextSteps = totalStepsFor(loopBeatsRef.current, neededRes);
        resolutionRef.current = neededRes;
        stepsRef.current = nextSteps;
        setResolutionState(neededRes);
      }
      // grow the loop only when the saved notes no longer fit inside it
      const neededBeats = fittingLoopBeats(span, resolutionRef.current, loopBeatsRef.current);
      if (neededBeats !== loopBeatsRef.current) {
        loopBeatsRef.current = neededBeats;
        stepsRef.current = totalStepsFor(neededBeats, resolutionRef.current);
        setLoopBeatsState(neededBeats);
      }
      commitPattern(notes);
      setBpm(entry.bpm);
      if (entry.instrument) setInstrument(entry.instrument);
      if (typeof entry.attack === "number") {
        globalAttackRef.current = entry.attack;
        setGlobalAttack(entry.attack);
      }
      if (typeof entry.delay === "number") {
        globalDelayRef.current = entry.delay;
        setGlobalDelay(entry.delay);
      }
      if (typeof entry.volume === "number") {
        globalVolumeRef.current = entry.volume;
        setGlobalVolume(entry.volume);
      }
      selectedRef.current = [];
      setSelected([]);
      setMarqueeOverride({ text: `loaded · ${entry.symbol}`, phase: "info" });
      setWindowStart((current) => {
        const lowest = Math.min(...notes.map((n) => n.pitch));
        if (!Number.isFinite(lowest)) return current;
        const next = clampWindowStart(lowest - 2);
        windowStartRef.current = next;
        releaseHeldOutsideWindow(next);
        return next;
      });
    },
    [commitPattern, loops, releaseHeldOutsideWindow, setBpm, setInstrument],
  );

  const deleteLoopEntry = useCallback(async (id: string) => {
    const next = await removeLoop(id);
    setLoops(next);
  }, []);

  const setVariationIndex = useCallback(
    (index: number) => {
      const max = Math.max(0, harmonicTree.variations.length - 1);
      const clamped = Number.isFinite(index) ? Math.min(max, Math.max(0, Math.round(index))) : 0;
      setVariationIndexState(clamped);
    },
    [harmonicTree.variations.length],
  );

  const commitVariation = useCallback(() => {
    if (variationNotesRef.current.length === 0) return;
    const locked = variationNotesRef.current.map((n) => ({ ...n }));
    commitPattern(locked);
    setVariationIndexState(0);
    selectedRef.current = [];
    setSelected([]);
    setChordTreeOpen(false);
    setMarqueeOverride({ text: "chordtree applied.", phase: "done" });
  }, [commitPattern]);

  const clearLoop = useCallback(() => {
    commitPattern([]);
    selectedRef.current = [];
    setSelected([]);
    setVariationIndexState(0);
    setAnalysisSummary(null);
    setMarqueeOverride(null);
    if (listeningRef.current) {
      const now = Date.now();
      const currentStep = wrapStep(
        Math.floor(advanceRecordingPhase(now)),
        stepsRef.current,
      );
      takeIdRef.current += 1;
      takeBasePatternRef.current = [];
      takeUndoPushedRef.current = false;
      liveCompletedRef.current = [];
      liveActiveSpansRef.current = [];
      activeNotePhaseRef.current = null;
      setLiveNotes([]);
      listenStartStepRef.current = currentStep;
      recordingPhaseRef.current = {
        startStep: currentStep,
        elapsedSteps: 0,
        lastAt: now,
        listenStartMs: now,
      };
      analysis.beginListening();
    }
  }, [advanceRecordingPhase, analysis, commitPattern]);

  // Desktop DAW keyboard shortcuts (Undo/Redo, Delete selected, Escape unselect, Space play/pause)
  useEffect(() => {
    if (typeof window === "undefined" || !window.addEventListener) return;
    const onKeyDown = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === "z") {
          e.preventDefault();
          if (e.shiftKey) redo();
          else undo();
          return;
        }
        if (key === "y") {
          e.preventDefault();
          redo();
          return;
        }
      }

      if (e.key === "Backspace" || e.key === "Delete") {
        if (selectedRef.current.length > 0 && !chordTreeOpenRef.current) {
          e.preventDefault();
          deleteSelected();
        }
        return;
      }

      if (e.key === "Escape") {
        if (!chordTreeOpenRef.current && selectedRef.current.length > 0) {
          e.preventDefault();
          clearSelection();
        }
        return;
      }

      if (e.key === " " && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (target?.closest?.("button,[role='button']")) return;
        e.preventDefault();
        toggleLoop();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearSelection, deleteSelected, redo, toggleLoop, undo]);

  // Live Marquee Process Status derivation (listening -> transposing -> done. want the chordtree? -> default CTA)
  const marqueeStatus = useMemo((): { text: string; phase: MarqueePhase } => {
    if (listening) {
      if (analysis.state === "requesting") {
        return { text: "opening mic..", phase: "listening" };
      }
      return { text: "listening..", phase: "listening" };
    }
    if (transposing) {
      return { text: "transposing..", phase: "transposing" };
    }
    if (armed && running) {
      return { text: "armed · transcribing midi..", phase: "transposing" };
    }
    if (armed) {
      return { text: "tap to see what you hear", phase: "armed" };
    }
    if (running) {
      return { text: "playing..", phase: "playing" };
    }
    if (marqueeOverride) {
      return marqueeOverride;
    }
    if (selectedInPattern.length > 0) {
      return {
        text: `${selectedInPattern.length} ${selectedInPattern.length === 1 ? "note" : "notes"} selected · effect matrix`,
        phase: "matrix",
      };
    }
    return { text: DEFAULT_MARQUEE_CTA, phase: "cta" };
  }, [analysis.state, armed, listening, marqueeOverride, running, selectedInPattern.length, transposing]);

  return {
    pattern,
    windowStart,
    bpm,
    morph,
    resolution,
    zoom,
    viewStart,
    visible,
    steps,
    running,
    paused,
    cursor,
    timeline,
    liveNotes,
    harmonicTree,
    variationIndex: safeVarIndex,
    variationNotes,
    isFullTimeline: visible >= steps && viewStart === 0,
    chordTreeOpen,
    sounding,
    held,
    chord,
    selected: selectedInPattern,
    loops,
    instrument,
    reverb,
    reverbOn,
    attack: shownAttack,
    delay: shownDelay,
    volume: shownVolume,
    globalVolume,
    listening,
    transposing,
    marqueeText: marqueeStatus.text,
    marqueePhase: marqueeStatus.phase,
    bpmArm,
    micMonitor,
    loopBeats,
    soloOriginal,
    soloTree,
    metronomeOn,
    armed,
    analysisState: analysis.state,
    analysisLevel: analysis.level,
    activePitch: analysis.activePitch,
    detectedBpm: analysis.detectedBpm,
    analysisSummary,
    canUndo: pastRef.current.length > 0,
    canRedo: futureRef.current.length > 0,
    toggleCell,
    tapNoteBlock,
    clearSelection,
    selectNote,
    selectNotes,
    nudgeLength,
    resizeNoteAt,
    moveNoteAt,
    deleteSelected,
    shiftWindow,
    scrollWindow,
    setBpm,
    setMorph,
    setResolution,
    setZoom,
    setViewStart,
    zoomAt,
    cancelTapToggle,
    panView,
    playLoop,
    pauseLoop,
    toggleLoop,
    seekTo,
    reorientFullTimeline,
    cycleResolution,
    toggleListen,
    toggleMicMonitor,
    toggleArm,
    focusNoteForEdit,
    setLoopBeats,
    setSoloOriginal,
    setSoloTree,
    toggleMetronome,
    setWindowRows,
    openChordTree,
    closeChordTree,
    setVariationIndex,
    commitVariation,
    toggleBpmArm,
    setInstrument,
    setReverb,
    toggleReverb,
    setAttack,
    setDelay,
    setVolume,
    pressKey,
    releaseKey,
    undo,
    redo,
    saveLoop,
    loadLoop,
    deleteLoop: deleteLoopEntry,
    clearLoop,
  };
}
