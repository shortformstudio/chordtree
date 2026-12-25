import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import {
  detectPitchFromWaveform,
  estimateBpm,
  type PerformedNote,
} from "@/lib/music/analysis";

export type AudioAnalysisState = "idle" | "requesting" | "active" | "denied" | "unsupported";

interface AudioAnalysisOptions {
  /** passive input meter monitoring so the top pickup indicator stays live */
  micMonitor?: boolean;
  /** listen for pulses and report a tempo */
  bpmArm: boolean;
  /** track performed notes for transcription */
  listening: boolean;
  onBpmDetected: (bpm: number) => void;
  /** a performed note was confirmed — draw it on the grid right away */
  onNoteStart?: (midi: number, startMs: number) => void;
  /** a held note kept sounding — stretch its live block with the timeline */
  onNoteProgress?: (midi: number, startMs: number, endMs: number) => void;
  /** the performed note let go — freeze its length */
  onNoteEnd?: (midi: number, startMs: number, endMs: number) => void;
  /** called if browser microphone permission is already granted so passive meter can wake */
  onPermissionAlreadyGranted?: () => void;
}

export interface AudioAnalysisApi {
  state: AudioAnalysisState;
  /** perceptual 0..1 microphone input amplitude (0 = nothing / silence) */
  level: number;
  /** currently detected MIDI pitch while audio input is sounding (null when silent) */
  activePitch: number | null;
  detectedBpm: number | null;
  /** synchronously unlock capture AudioContext inside a user click/tap gesture */
  primeCapture: () => void;
  /** reset the microphone buffers for a fresh listening pass */
  beginListening: () => void;
  /** finalize the current pass and return what was performed */
  finishListening: () => { performed: PerformedNote[]; onsets: number[] };
}

interface MediaTrackLike {
  stop(): void;
  enabled?: boolean;
  muted?: boolean;
  readyState?: string;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface MediaStreamLike {
  getTracks(): Array<MediaTrackLike>;
}

interface AudioNodeLike {
  connect(node: unknown): void;
  disconnect?: () => void;
}

interface FilterNodeLike extends AudioNodeLike {
  type: string;
  frequency: { value: number };
}

interface GainNodeLike extends AudioNodeLike {
  gain: { value: number };
}

interface AnalyserNodeLike extends AudioNodeLike {
  fftSize: number;
  frequencyBinCount: number;
  smoothingTimeConstant: number;
  getFloatFrequencyData(target: Float32Array): void;
  getFloatTimeDomainData(target: Float32Array): void;
}

interface MicContextLike {
  sampleRate: number;
  state?: string;
  destination?: unknown;
  resume?: () => Promise<void>;
  createMediaStreamSource(stream: MediaStreamLike): AudioNodeLike;
  createAnalyser(): AnalyserNodeLike;
  createGain?: () => GainNodeLike;
  createBiquadFilter?: () => FilterNodeLike;
  close(): Promise<void>;
}

const SAMPLE_MS = 16;

/**
 * Convert raw linear RMS into a perceptual dBFS meter level (0..1).
 * -56 dBFS (room silence floor) -> 0
 * -11 dBFS (healthy loud voice/instrument) -> 1
 */
export function rmsToMeterLevel(rms: number): number {
  if (!Number.isFinite(rms) || rms <= 0.0014) return 0;
  const db = 20 * Math.log10(rms);
  const floorDb = -56;
  const ceilDb = -11;
  if (db <= floorDb) return 0;
  if (db >= ceilDb) return 1;
  return (db - floorDb) / (ceilDb - floorDb);
}

/**
 * Live audio analysis for microphone pickup metering, BPM pulse detection,
 * and low-latency audio-to-MIDI note transcription.
 */
export function useAudioAnalysis({
  micMonitor = false,
  bpmArm,
  listening,
  onBpmDetected,
  onNoteStart,
  onNoteProgress,
  onNoteEnd,
  onPermissionAlreadyGranted,
}: AudioAnalysisOptions): AudioAnalysisApi {
  const [state, setState] = useState<AudioAnalysisState>("idle");
  const [level, setLevel] = useState(0);
  const [activePitch, setActivePitch] = useState<number | null>(null);
  const [detectedBpm, setDetectedBpm] = useState<number | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const sharedCtxRef = useRef<MicContextLike | null>(null);
  const performedRef = useRef<PerformedNote[]>([]);
  const onsetsRef = useRef<number[]>([]);
  const activeNoteRef = useRef<PerformedNote | null>(null);
  const listenStartRef = useRef<number>(Date.now());
  const smoothedLevelRef = useRef(0);

  const listeningRef = useRef(listening);
  listeningRef.current = listening;
  const bpmArmRef = useRef(bpmArm);
  bpmArmRef.current = bpmArm;
  const onBpmRef = useRef(onBpmDetected);
  onBpmRef.current = onBpmDetected;
  const onNoteStartRef = useRef(onNoteStart);
  onNoteStartRef.current = onNoteStart;
  const onNoteProgressRef = useRef(onNoteProgress);
  onNoteProgressRef.current = onNoteProgress;
  const onNoteEndRef = useRef(onNoteEnd);
  onNoteEndRef.current = onNoteEnd;
  const onPermGrantedRef = useRef(onPermissionAlreadyGranted);
  onPermGrantedRef.current = onPermissionAlreadyGranted;

  const ensureCaptureContext = useCallback((): MicContextLike | null => {
    if (Platform.OS !== "web") return null;
    const existing = sharedCtxRef.current;
    if (existing && existing.state !== "closed") {
      if (existing.state === "suspended" && existing.resume) {
        void existing.resume().catch(() => undefined);
      }
      return existing;
    }
    const g = globalThis as unknown as {
      AudioContext?: new () => MicContextLike;
      webkitAudioContext?: new () => MicContextLike;
    };
    const Ctor = g.AudioContext ?? g.webkitAudioContext;
    if (!Ctor) return null;
    try {
      const created = new Ctor();
      sharedCtxRef.current = created;
      if (created.state === "suspended" && created.resume) {
        void created.resume().catch(() => undefined);
      }
      return created;
    } catch {
      return null;
    }
  }, []);

  const primeCapture = useCallback(() => {
    ensureCaptureContext();
    setState((prev) => {
      if (prev === "denied") {
        setRetryNonce((n) => n + 1);
        return "idle";
      }
      return prev;
    });
  }, [ensureCaptureContext]);

  // If browser microphone permission is already granted from earlier use, wake
  // the passive top pickup indicator automatically on the user's first gesture.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    let disposed = false;
    let detachGesture: (() => void) | null = null;

    const nav = (globalThis as unknown as {
      navigator?: {
        permissions?: {
          query?: (desc: { name: string }) => Promise<{ state?: string }>;
        };
      };
    }).navigator;

    if (!nav?.permissions?.query) return;

    void nav.permissions
      .query({ name: "microphone" })
      .then((status) => {
        if (disposed || status?.state !== "granted") return;
        const onFirstGesture = (): void => {
          detachGesture?.();
          detachGesture = null;
          ensureCaptureContext();
          onPermGrantedRef.current?.();
        };
        window.addEventListener("pointerdown", onFirstGesture, { once: true });
        window.addEventListener("keydown", onFirstGesture, { once: true });
        detachGesture = () => {
          window.removeEventListener("pointerdown", onFirstGesture);
          window.removeEventListener("keydown", onFirstGesture);
        };
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      detachGesture?.();
    };
  }, [ensureCaptureContext]);

  const finalizeActive = useCallback(() => {
    const note = activeNoteRef.current;
    if (!note) return;
    activeNoteRef.current = null;
    onNoteEndRef.current?.(note.midi, note.startMs, note.endMs);
    if (note.endMs - note.startMs >= 30) {
      performedRef.current.push({ ...note });
    }
  }, []);

  const beginListening = useCallback(() => {
    ensureCaptureContext();
    performedRef.current = [];
    onsetsRef.current = [];
    activeNoteRef.current = null;
    listenStartRef.current = Date.now();
    listeningRef.current = true;
  }, [ensureCaptureContext]);

  const finishListening = useCallback(() => {
    listeningRef.current = false;
    finalizeActive();
    const performed = performedRef.current.map((note) => ({ ...note }));
    const onsets = [...onsetsRef.current];
    performedRef.current = [];
    onsetsRef.current = [];
    return { performed, onsets };
  }, [finalizeActive]);

  const active = micMonitor || bpmArm || listening;

  useEffect(() => {
    if (!active) {
      setState((prev) => (prev === "denied" || prev === "unsupported" ? prev : "idle"));
      smoothedLevelRef.current = 0;
      setLevel(0);
      return;
    }

    if (Platform.OS !== "web") {
      setState("unsupported");
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stream: MediaStreamLike | null = null;
    const detachNodes: Array<() => void> = [];
    const detachTrackListeners: Array<() => void> = [];

    const stop = (): void => {
      if (timer) clearTimeout(timer);
      timer = null;
      while (detachTrackListeners.length > 0) {
        detachTrackListeners.pop()?.();
      }
      while (detachNodes.length > 0) {
        try {
          detachNodes.pop()?.();
        } catch {
          // ignore disconnect errors
        }
      }
      finalizeActive();
      stream?.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // already stopped
        }
      });
      stream = null;
    };

    const listen = async (): Promise<void> => {
      setState("requesting");
      try {
        const g = globalThis as unknown as {
          navigator?: {
            mediaDevices?: { getUserMedia?: (constraints: unknown) => Promise<MediaStreamLike> };
          };
          AudioContext?: new () => MicContextLike;
          webkitAudioContext?: new () => MicContextLike;
        };
        const getUserMedia = g.navigator?.mediaDevices?.getUserMedia;
        if (!getUserMedia) {
          setState("unsupported");
          return;
        }

        const context = ensureCaptureContext();
        if (!context) {
          setState("unsupported");
          return;
        }

        let media: MediaStreamLike;
        try {
          media = await getUserMedia.call(g.navigator?.mediaDevices, {
            audio: {
              echoCancellation: false,
              noiseSuppression: false,
              autoGainControl: true,
            },
          });
        } catch (firstErr) {
          const errName = (firstErr as { name?: string } | null)?.name ?? "";
          if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
            throw firstErr;
          }
          media = await getUserMedia.call(g.navigator?.mediaDevices, { audio: true });
        }
        if (cancelled) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        for (const track of media.getTracks()) {
          if (track.enabled === false) track.enabled = true;
          if (track.addEventListener && track.removeEventListener) {
            const onEnded = (): void => {
              if (cancelled) return;
              const anyLive = media
                .getTracks()
                .some((t) => t.readyState === undefined || t.readyState === "live");
              if (!anyLive) {
                cancelled = true;
                stop();
                smoothedLevelRef.current = 0;
                setLevel(0);
                setState("denied");
              }
            };
            track.addEventListener("ended", onEnded);
            detachTrackListeners.push(() => track.removeEventListener?.("ended", onEnded));
          }
        }

        if (context.state === "suspended" && context.resume) {
          try {
            await context.resume();
          } catch {
            // retried on tick
          }
        }

        const source = context.createMediaStreamSource(media);
        const analyser = context.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.04;

        // High-pass at 42 Hz strips AC/desk rumble before pitch & onset measurement
        if (context.createBiquadFilter) {
          const hp = context.createBiquadFilter();
          hp.type = "highpass";
          hp.frequency.value = 42;
          source.connect(hp);
          hp.connect(analyser);
          detachNodes.push(() => hp.disconnect?.());
        } else {
          source.connect(analyser);
        }
        detachNodes.push(() => source.disconnect?.());

        // Connect analyser through a 0-gain mute node to destination so Chromium
        // and WebKit audio threads always pull live MediaStream quanta!
        if (context.createGain && context.destination) {
          const silentGain = context.createGain();
          silentGain.gain.value = 0;
          analyser.connect(silentGain);
          silentGain.connect(context.destination);
          detachNodes.push(() => silentGain.disconnect?.());
        }
        detachNodes.push(() => analyser.disconnect?.());

        listenStartRef.current = Date.now();
        setState("active");

        const buffer = new Float32Array(analyser.fftSize);
        let emaRms = 0.002;
        let prevRms = 0;
        let lastOnset = 0;
        let lastBpmEmit = 0;
        let pending: { midi: number; frames: number; startMs: number } | null = null;

        const recordOnset = (now: number): void => {
          onsetsRef.current = [...onsetsRef.current.filter((t) => now - t < 7500), now];
          if (bpmArmRef.current) {
            const recent = onsetsRef.current;
            if (recent.length >= 2 && now - lastBpmEmit > 320) {
              const estimate = estimateBpm(recent);
              if (estimate) {
                lastBpmEmit = now;
                setDetectedBpm(estimate);
                onBpmRef.current(estimate);
              }
            }
          }
        };

        const tick = (): void => {
          if (cancelled) return;
          if (context.state === "suspended" && context.resume) {
            void context.resume().catch(() => undefined);
          }

          analyser.getFloatTimeDomainData(buffer);
          let mean = 0;
          for (let i = 0; i < buffer.length; i += 1) {
            const s = buffer[i];
            if (Number.isFinite(s)) mean += s;
          }
          mean /= buffer.length;

          let power = 0;
          let peak = 0;
          for (let i = 0; i < buffer.length; i += 1) {
            const s = (Number.isFinite(buffer[i]) ? buffer[i] : mean) - mean;
            power += s * s;
            const abs = Math.abs(s);
            if (abs > peak) peak = abs;
          }
          const rms = Math.sqrt(power / buffer.length);
          const effectiveAmp = Math.max(rms, peak * 0.42);
          const targetMeter = rmsToMeterLevel(effectiveAmp);
          const prevMeter = smoothedLevelRef.current;
          const nextMeter =
            targetMeter >= prevMeter
              ? prevMeter * 0.22 + targetMeter * 0.78
              : prevMeter * 0.8 + targetMeter * 0.2;
          const cleanMeter = nextMeter < 0.025 ? 0 : Math.min(1, nextMeter);
          smoothedLevelRef.current = cleanMeter;
          setLevel(cleanMeter);

          const now = Date.now();
          const listeningNow = listeningRef.current;
          const elapsed = now - listenStartRef.current;

          // Adaptive flux onset detection for claps, taps, strums, and vocal attacks
          const fluxThreshold = Math.max(0.0022, emaRms * 1.35);
          if (
            rms > fluxThreshold &&
            rms > prevRms * 1.24 &&
            now - lastOnset > 135
          ) {
            lastOnset = now;
            recordOnset(now);
          }
          emaRms = emaRms * 0.88 + rms * 0.12;

          const pitch = rms > 0.0012 ? detectPitchFromWaveform(buffer, context.sampleRate) : null;

          if (listeningNow) {
            if (pitch && pitch.clarity >= 0.32) {
              const current = activeNoteRef.current;
              const exactMidi = pitch.exactMidi ?? pitch.midi;
              // Vibrato hysteresis: keep holding the active pitch unless the voice moves
              // >= 0.68 semitones away, preventing micro-vibrato note splintering.
              const resolvedMidi =
                current && Math.abs(exactMidi - current.midi) < 0.68
                  ? current.midi
                  : pitch.midi;

              if (current && current.midi === resolvedMidi) {
                current.endMs = elapsed;
                onNoteProgressRef.current?.(current.midi, current.startMs, elapsed);
                pending = null;
              } else if (pending && pending.midi === resolvedMidi) {
                pending.frames += 1;
              } else {
                pending = { midi: resolvedMidi, frames: 1, startMs: elapsed };
              }

              // Frame-1 (~16ms) instant confirmation for clear pitches
              const requiredFrames = pitch.clarity >= 0.37 && rms > 0.0018 ? 1 : 2;
              if (pending && pending.frames >= requiredFrames) {
                if (current && current.midi !== pending.midi) finalizeActive();
                const latest = activeNoteRef.current;
                if (!latest || latest.midi !== pending.midi) {
                  activeNoteRef.current = {
                    midi: pending.midi,
                    startMs: pending.startMs,
                    endMs: elapsed,
                  };
                  setActivePitch(pending.midi);
                  onNoteStartRef.current?.(pending.midi, pending.startMs);
                  if (now - lastOnset > 135) {
                    lastOnset = now;
                    recordOnset(now);
                  }
                }
                pending = null;
              }
            } else {
              pending = null;
              const current = activeNoteRef.current;
              if (current && elapsed - current.endMs > 95) {
                setActivePitch(null);
                finalizeActive();
              }
            }
          } else {
            pending = null;
            if (activeNoteRef.current) {
              setActivePitch(null);
              finalizeActive();
            }
          }

          prevRms = rms;
          timer = setTimeout(tick, SAMPLE_MS);
        };

        tick();
      } catch {
        stop();
        if (!cancelled) {
          smoothedLevelRef.current = 0;
          setLevel(0);
          setActivePitch(null);
          setState("denied");
        }
      }
    };

    void listen();

    return () => {
      cancelled = true;
      stop();
    };
  }, [active, ensureCaptureContext, finalizeActive, retryNonce]);

  useEffect(
    () => () => {
      const ctx = sharedCtxRef.current;
      sharedCtxRef.current = null;
      if (ctx) void ctx.close().catch(() => undefined);
    },
    [],
  );

  return { state, level, activePitch, detectedBpm, primeCapture, beginListening, finishListening };
}
