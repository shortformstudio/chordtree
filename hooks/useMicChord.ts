import { useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import { chromaFromSpectrum, detectChordFromChroma, type ChordResult } from "@/lib/music/chords";

export type MicState = "idle" | "requesting" | "listening" | "denied" | "unsupported";

interface MicApi {
  state: MicState;
  chord: ChordResult | null;
  level: number;
}

interface MediaStreamLike {
  getTracks(): Array<{ stop(): void }>;
}

interface MicContextLike {
  sampleRate: number;
  createMediaStreamSource(stream: MediaStreamLike): { connect(node: unknown): void };
  createAnalyser(): {
    fftSize: number;
    frequencyBinCount: number;
    smoothingTimeConstant: number;
    getFloatFrequencyData(target: Float32Array): void;
  };
  close(): Promise<void>;
}

const HOLD_MS = 900;

/**
 * Listens to the room and names the chord it hears.
 * The web build uses the browser's analyser; native needs a dev build with a
 * native audio-capture module, so it reports "unsupported" there.
 */
export function useMicChord(active: boolean): MicApi {
  const [state, setState] = useState<MicState>("idle");
  const [chord, setChord] = useState<ChordResult | null>(null);
  const [level, setLevel] = useState(0);
  const lastHeard = useRef<{ chord: ChordResult | null; at: number }>({ chord: null, at: 0 });

  useEffect(() => {
    if (!active) {
      setState("idle");
      setChord(null);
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
    let ctx: MicContextLike | null = null;

    const stop = (): void => {
      if (timer) clearTimeout(timer);
      timer = null;
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      if (ctx) {
        void ctx.close().catch(() => undefined);
        ctx = null;
      }
    };

    const listen = async (): Promise<void> => {
      setState("requesting");
      try {
        const g = globalThis as unknown as {
          navigator?: { mediaDevices?: { getUserMedia?: (constraints: unknown) => Promise<MediaStreamLike> } };
          AudioContext?: new () => MicContextLike;
          webkitAudioContext?: new () => MicContextLike;
        };
        const getUserMedia = g.navigator?.mediaDevices?.getUserMedia;
        const Ctor = g.AudioContext ?? g.webkitAudioContext;
        if (!getUserMedia || !Ctor) {
          setState("unsupported");
          return;
        }

        const media = await getUserMedia.call(g.navigator?.mediaDevices, {
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        if (cancelled) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;

        const context = new Ctor();
        ctx = context;
        const source = context.createMediaStreamSource(media);
        const analyser = context.createAnalyser();
        analyser.fftSize = 4096;
        analyser.smoothingTimeConstant = 0.55;
        source.connect(analyser);
        setState("listening");

        const bins = new Float32Array(analyser.frequencyBinCount);
        const hzPerBin = context.sampleRate / analyser.fftSize;
        const binHz = Array.from({ length: bins.length }, (_, i) => i * hzPerBin);

        const tick = (): void => {
          if (cancelled) return;
          analyser.getFloatFrequencyData(bins);
          const magnitudes = Array.from(bins, (db) =>
            Number.isFinite(db) ? Math.pow(10, db / 20) : 0,
          );
          const chroma = chromaFromSpectrum(magnitudes, binHz);
          const energy = chroma.reduce((sum, value) => sum + value, 0);
          setLevel(Math.min(1, energy / 1.6));

          const heard = detectChordFromChroma(chroma);
          const now = Date.now();
          if (heard) {
            lastHeard.current = { chord: heard, at: now };
            setChord((previous) => (previous?.symbol === heard.symbol ? previous : heard));
          } else if (lastHeard.current.chord && now - lastHeard.current.at < HOLD_MS) {
            // hold the last clear reading through gaps in the room
          } else {
            setChord((previous) => (previous === null ? previous : null));
          }

          timer = setTimeout(tick, 160);
        };

        tick();
      } catch {
        if (!cancelled) setState("denied");
      }
    };

    void listen();

    return () => {
      cancelled = true;
      stop();
    };
  }, [active]);

  return { state, chord, level };
}
