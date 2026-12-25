jest.mock("react-native", () => ({ Platform: { OS: "web" } }));

import { mixColor } from "@/constants/colors";
import { createAudioEngine } from "@/lib/audio/engine";
import {
  applyAttack,
  applyDelay,
  ATTACK_STEPS,
  dataUriCacheSize,
  DEFAULT_SAMPLE_RATE,
  DELAY_STEPS,
  INSTRUMENTS,
  MAX_DATA_URI_CACHE,
  mixWet,
  noteDataUri,
  quantiseAttack,
  quantiseDelay,
  quantiseReverb,
  renderInstrumentSamples,
  renderWithReverb,
} from "@/lib/audio/synth";
import { sanitizeSavedLoop } from "@/lib/loops";
import {
  detectKey,
  detectPitchFromWaveform,
  estimateBpm,
  liveNoteSpans,
  overlayNotes,
  quantizePerformance,
  smoothHumanPitch,
  splitLoopSpan,
  summarizePerformance,
  wrapStep,
  type PerformedNote,
} from "@/lib/music/analysis";
import { keyboardLayout, lerpBox } from "@/lib/music/keyboardLayout";
import { clampWindowStart } from "@/lib/music/pitch";
import {
  addNote,
  alignViewStart,
  MAX_BPM,
  MIN_BPM,
  moveNote,
  moveNoteSet,
  noteKey,
  removeNote,
  rescalePattern,
  RESOLUTIONS,
  resizeNote,
  toggleNote,
  totalSteps,
  transposePattern,
  visibleSteps,
  type PatternNote,
  type Resolution,
} from "@/lib/music/sequencer";
import { rowAtY, rowBands } from "@/lib/music/staff";

/** Deterministic PRNG so every chaos/fuzz run is reproducible. */
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function assertValidPattern(pattern: readonly PatternNote[], steps: number): void {
  const seen = new Set<string>();
  for (let i = 0; i < pattern.length; i += 1) {
    const n = pattern[i];
    expect(Number.isInteger(n.pitch)).toBe(true);
    expect(n.pitch).toBeGreaterThanOrEqual(0);
    expect(n.pitch).toBeLessThanOrEqual(127);
    expect(Number.isInteger(n.step)).toBe(true);
    expect(n.step).toBeGreaterThanOrEqual(0);
    expect(n.step).toBeLessThan(steps);
    expect(Number.isInteger(n.length)).toBe(true);
    expect(n.length).toBeGreaterThanOrEqual(1);
    expect(n.step + n.length).toBeLessThanOrEqual(steps);

    const key = noteKey(n);
    expect(seen.has(key)).toBe(false);
    seen.add(key);

    if (i > 0) {
      const prev = pattern[i - 1];
      const ordered = prev.step < n.step || (prev.step === n.step && prev.pitch < n.pitch);
      expect(ordered).toBe(true);
    }
  }
}

describe("chaos arena 1 — sequencer & resolution state-machine fuzzing", () => {
  it("preserves every grid invariant across 500 randomized edits, drags, and resolution flips", () => {
    const rand = mulberry32(0xc0ffee42);
    let resolution: Resolution = 1;
    let steps = totalSteps(resolution);
    let pattern: PatternNote[] = [];
    let viewStart = 0;

    const wildNums = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -999, 0, 9999];

    for (let op = 0; op < 500; op += 1) {
      const choice = Math.floor(rand() * 8);
      const noisy = rand() < 0.12;
      const randPitch = noisy
        ? wildNums[Math.floor(rand() * wildNums.length)]
        : 36 + Math.floor(rand() * 48);
      const randStep = noisy
        ? wildNums[Math.floor(rand() * wildNums.length)]
        : Math.floor(rand() * (steps + 12)) - 4;
      const randLen = noisy
        ? wildNums[Math.floor(rand() * wildNums.length)]
        : Math.floor(rand() * 20) - 2;

      switch (choice) {
        case 0:
          pattern = addNote(pattern, randPitch, randStep, randLen, steps);
          break;
        case 1:
          if (Number.isFinite(randPitch)) {
            pattern = toggleNote(pattern, Math.max(0, Math.min(127, Math.round(randPitch))), randStep, steps);
          }
          break;
        case 2:
          if (pattern.length > 0) {
            const pick = pattern[Math.floor(rand() * pattern.length)];
            pattern = resizeNote(pattern, pick.pitch, pick.step, randLen, steps);
          }
          break;
        case 3:
          if (pattern.length > 0 && Number.isFinite(randPitch)) {
            const pick = pattern[Math.floor(rand() * pattern.length)];
            const toPitch = Math.max(0, Math.min(127, Math.round(randPitch)));
            pattern = moveNote(pattern, pick.pitch, pick.step, toPitch, randStep, steps);
          }
          break;
        case 4:
          if (pattern.length > 1) {
            const subset = pattern.filter(() => rand() < 0.4);
            const dPitch = Math.floor(rand() * 11) - 5;
            const dStep = Math.floor(rand() * 17) - 8;
            pattern = moveNoteSet(pattern, subset, dPitch, dStep, steps, { low: 24, high: 108 }).pattern;
          }
          break;
        case 5: {
          const nextRes = RESOLUTIONS[Math.floor(rand() * RESOLUTIONS.length)];
          pattern = rescalePattern(pattern, resolution, nextRes);
          resolution = nextRes;
          steps = totalSteps(resolution);
          break;
        }
        case 6:
          if (pattern.length > 0) {
            const pick = pattern[Math.floor(rand() * pattern.length)];
            pattern = removeNote(pattern, pick.pitch, pick.step);
          }
          break;
        case 7: {
          const vis = visibleSteps(steps, 1);
          viewStart = alignViewStart(randStep, viewStart, vis, steps);
          expect(viewStart).toBeGreaterThanOrEqual(0);
          expect(viewStart).toBeLessThanOrEqual(Math.max(0, steps - vis));
          break;
        }
      }

      assertValidPattern(pattern, steps);
    }

    // Also verify transpose clamping through rescalePattern
    const transposed = rescalePattern(transposePattern(pattern, 200), resolution, 1);
    assertValidPattern(transposed, totalSteps(1));
  });

  it("keeps musical beat positions intact across 16th -> 64th -> 32nd -> 16th round-trips", () => {
    const base: PatternNote[] = [
      { pitch: 60, step: 0, length: 4 }, // m1 beat 1
      { pitch: 64, step: 16, length: 4 }, // m2 beat 1
      { pitch: 67, step: 32, length: 8 }, // m3 beat 1
      { pitch: 72, step: 48, length: 16 }, // m4 beat 1..4
    ];
    const at64 = rescalePattern(base, 1, 4);
    expect(at64.map((n) => [n.step, n.length])).toEqual([
      [0, 16],
      [64, 16],
      [128, 32],
      [192, 64],
    ]);
    const at32 = rescalePattern(at64, 4, 2);
    const backTo16 = rescalePattern(at32, 2, 1);
    expect(backTo16).toEqual(base);
  });
});

describe("chaos arena 2 — loop-seam wrap & transcription storm", () => {
  it("splits sustained notes cleanly across the Measure 4 -> Measure 1 loop boundary", () => {
    // 64-step loop: note starting at step 61 lasting 7 steps -> sorted [0..3] (len 4) + [61..63] (len 3)
    const split = splitLoopSpan(65, 61, 7, 64);
    expect(split).toEqual([
      { pitch: 65, step: 0, length: 4 },
      { pitch: 65, step: 61, length: 3 },
    ]);
    assertValidPattern(split, 64);

    // Same via liveNoteSpans and quantizePerformance at 120 bpm (125 ms / 16th step)
    const note: PerformedNote = { midi: 65, startMs: 61 * 125, endMs: 68 * 125 };
    expect(liveNoteSpans(note, 120, 1, 64, 0)).toEqual(split);
    expect(quantizePerformance([note], 120, 1, 64, 0)).toEqual(split);
  });

  it("caps multi-loop drones at one full loop without overlapping themselves", () => {
    // Singing one uninterrupted 45-second drone across a 64-step loop starting at step 20
    const drone = splitLoopSpan(60, 20, 400, 64);
    assertValidPattern(drone, 64);
    const coveredSteps = drone.reduce((sum, n) => sum + n.length, 0);
    expect(coveredSteps).toBe(64);
    expect(drone).toEqual([
      { pitch: 60, step: 0, length: 20 },
      { pitch: 60, step: 20, length: 44 },
    ]);
  });

  it("survives 250 chaotic performed notes with NaNs, clock skew, negative timestamps, and dense trills", () => {
    const rand = mulberry32(0xbadf00d);
    const performed: PerformedNote[] = [
      { midi: Number.NaN, startMs: 0, endMs: 500 },
      { midi: 60, startMs: Number.POSITIVE_INFINITY, endMs: 500 },
      { midi: 64, startMs: 800, endMs: 200 }, // inverted clock skew
      { midi: 67, startMs: -250, endMs: 120 }, // negative startMs
    ];

    for (let i = 0; i < 250; i += 1) {
      const startMs = (rand() - 0.1) * 20000;
      const endMs = startMs + (rand() - 0.15) * 2500;
      const midi = Math.floor(rand() * 140) - 10;
      performed.push({ midi, startMs, endMs });
    }

    const quantized = quantizePerformance(performed, 138, 2, totalSteps(2), -7);
    assertValidPattern(quantized, totalSteps(2));

    const merged = overlayNotes(quantized, quantized);
    expect(merged).toEqual(quantized);

    const summary = summarizePerformance(merged, Number.NaN, 2);
    expect(summary.bpm).toBeGreaterThanOrEqual(MIN_BPM);
    expect(summary.bpm).toBeLessThanOrEqual(MAX_BPM);
    expect(summary.noteCount).toBe(merged.length);
  });
});

describe("chaos arena 3 — pitch detector & tempo estimator signal fuzzing", () => {
  it("recovers accurate pitch even when waveform buffers contain sporadic NaN/Infinity dropouts", () => {
    const sr = 44100;
    const buf = new Float32Array(2048);
    for (let i = 0; i < buf.length; i += 1) {
      buf[i] = 0.55 * Math.sin((2 * Math.PI * 440 * i) / sr);
    }
    // Poison several samples with NaN and Infinity
    buf[17] = Number.NaN;
    buf[512] = Number.POSITIVE_INFINITY;
    buf[1024] = Number.NEGATIVE_INFINITY;

    const detected = detectPitchFromWaveform(buf, sr);
    expect(detected).not.toBeNull();
    expect(detected?.midi).toBe(69);
  });

  it("never throws or returns NaN on pathological buffers and extreme sample rates", () => {
    const dcRail = new Float32Array(2048).fill(0.95);
    expect(detectPitchFromWaveform(dcRail, 44100)).toBeNull();
    expect(detectPitchFromWaveform(new Float32Array(0), 44100)).toBeNull();
    expect(detectPitchFromWaveform(new Float32Array(10).fill(0.5), 44100)).toBeNull();
    expect(detectPitchFromWaveform(dcRail, 0)).toBeNull();
    expect(detectPitchFromWaveform(dcRail, -48000)).toBeNull();
    expect(detectPitchFromWaveform(dcRail, Number.NaN)).toBeNull();

    // 192 kHz studio interface buffer (needs >= 16 decimated samples -> 4096 samples)
    const hiRes = new Float32Array(4096);
    for (let i = 0; i < hiRes.length; i += 1) {
      hiRes[i] = 0.5 * Math.sin((2 * Math.PI * 261.63 * i) / 192000);
    }
    expect(detectPitchFromWaveform(hiRes, 192000)?.midi).toBe(60);
  });

  it("fuzzes estimateBpm and detectKey with unsorted, duplicate, NaN, and bounce-storm inputs", () => {
    expect(
      estimateBpm([Number.NaN, 1000, 500, 500, 1500, Number.POSITIVE_INFINITY, 0, 2000]),
    ).toBe(120);
    // Pure sub-140ms contact bounce noise -> null
    expect(estimateBpm([0, 12, 25, 39, 51])).toBeNull();

    expect(detectKey([Number.NaN, Number.POSITIVE_INFINITY])).toBeNull();
    expect(wrapStep(Number.NaN, 0)).toBe(0);
  });

  it("stabilizes natural vocal vibrato, rejects 1-frame octave glitches, and survives NaNs in smoothHumanPitch", () => {
    expect(smoothHumanPitch([], Number.NaN, 0.9, 60)).toBeNull();

    // Vibrato oscillating ±0.42 semitones around A4 (69) stays rock-steady on MIDI 69
    let hist: number[] = [];
    let locked: number | null = 69;
    for (let i = 0; i < 40; i += 1) {
      const vibrato = 69 + Math.sin(i * 0.85) * 0.42;
      const res = smoothHumanPitch(hist, vibrato, 0.72, locked);
      expect(res).not.toBeNull();
      expect(res?.midi).toBe(69);
      hist = res!.nextHistory;
      locked = res!.midi;
    }

    // Single-frame octave-jump glitch (+12 semitones) is swallowed by median-of-3
    const glitch = smoothHumanPitch([69.0, 69.05], 81.0, 0.85, 69);
    expect(glitch?.midi).toBe(69);

    // Genuine step up to C5 (72) cleanly locks onto 72
    const step1 = smoothHumanPitch([69.0, 72.0], 72.0, 0.9, 69);
    expect(step1?.midi).toBe(72);
  });
});

describe("chaos arena 4 — synth DSP safety & bounded LRU cache pressure", () => {
  it("clamps runaway delay feedback, negative sample rates, NaN midis, and NaN sample buffers", () => {
    const samples = renderInstrumentSamples(Number.NaN, "rhodes", {
      durationSec: -5,
      sampleRate: -100,
      velocity: 99,
    });
    expect(samples.length).toBeGreaterThan(0);
    expect(samples.every((v) => Number.isFinite(v) && v >= -1 && v <= 1)).toBe(true);

    // Runaway feedback = 50 must still stay finite and bounded within [-1, 1]
    const pulse = new Float32Array(4000);
    pulse[0] = 1;
    pulse[1] = Number.NaN;
    const delayed = applyDelay(pulse, DEFAULT_SAMPLE_RATE, 0.02, 5, 50);
    expect(delayed.every((v) => Number.isFinite(v) && v >= -1 && v <= 1)).toBe(true);

    const attacked = applyAttack(pulse, -10, Number.NaN);
    expect(attacked).toBe(pulse);

    const mixed = mixWet(pulse, new Float32Array([Number.NaN, 0.5]), Number.NaN);
    expect(mixed.every((v) => Number.isFinite(v) && v >= -1 && v <= 1)).toBe(true);

    expect(quantiseAttack(Number.POSITIVE_INFINITY)).toBe(ATTACK_STEPS[ATTACK_STEPS.length - 1]);
    expect(quantiseDelay(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(quantiseReverb(Number.POSITIVE_INFINITY)).toBe(1);
  });

  it("enforces MAX_DATA_URI_CACHE under heavy multi-knob / multi-voice sweeps", () => {
    let idx = 0;
    for (const inst of INSTRUMENTS) {
      for (const atk of ATTACK_STEPS.slice(0, 5)) {
        for (const dly of DELAY_STEPS.slice(0, 5)) {
          const midi = 48 + (idx % 24);
          const uri = noteDataUri(midi, inst.id, 0, {
            durationSec: 0.05,
            sampleRate: 8000,
            attackSec: atk,
            delaySec: dly,
          });
          expect(uri.startsWith("data:audio/wav;base64,")).toBe(true);
          idx += 1;
        }
      }
    }
    // one sweep pass per instrument × 5 attack × 5 delay detents
    expect(idx).toBe(INSTRUMENTS.length * 5 * 5);
    expect(dataUriCacheSize()).toBeLessThanOrEqual(MAX_DATA_URI_CACHE);

    const rendered = renderWithReverb(60, "xylophone", 0.5, {
      durationSec: 0.08,
      sampleRate: 8000,
      attackSec: 0.02,
      delaySec: 0.09,
    });
    expect(rendered.every((v) => Number.isFinite(v) && v >= -1 && v <= 1)).toBe(true);
  });
});

describe("chaos arena 5 — WebAudioEngine polyphony voice-stealing & knob storm", () => {
  const originalAudioCtx = (globalThis as Record<string, unknown>).AudioContext;

  afterEach(() => {
    if (originalAudioCtx === undefined) {
      delete (globalThis as Record<string, unknown>).AudioContext;
    } else {
      (globalThis as Record<string, unknown>).AudioContext = originalAudioCtx;
    }
  });

  it("steals oldest voices past 24-note polyphony and survives NaN/glissando storms without leaking", async () => {
    let liveSources = 0;
    let maxConcurrentSources = 0;

    class MockAudioContext {
      currentTime = 1.5;
      state = "suspended";
      destination = {};
      sampleRate = DEFAULT_SAMPLE_RATE;
      async resume(): Promise<void> {
        this.state = "running";
      }
      createGain() {
        return {
          gain: {
            value: 1,
            setValueAtTime(v: number) {
              this.value = v;
            },
            linearRampToValueAtTime(v: number) {
              this.value = v;
            },
            exponentialRampToValueAtTime(v: number) {
              this.value = v;
            },
            cancelScheduledValues() {},
          },
          connect() {},
        };
      }
      createBuffer(_ch: number, len: number) {
        const data = new Float32Array(len);
        return {
          getChannelData: () => data,
        };
      }
      createBufferSource() {
        let running = false;
        return {
          buffer: null as unknown,
          connect() {},
          start() {
            running = true;
            liveSources += 1;
            maxConcurrentSources = Math.max(maxConcurrentSources, liveSources);
          },
          stop() {
            if (running) {
              running = false;
              liveSources -= 1;
            }
          },
        };
      }
    }

    (globalThis as Record<string, unknown>).AudioContext = MockAudioContext;

    const engine = createAudioEngine();
    expect(engine.kind).toBe("web");
    await engine.unlock();

    // Ignore NaN MIDI notes gracefully
    engine.noteOn(Number.NaN, Number.NaN);
    engine.noteOff(Number.NaN);
    expect(liveSources).toBe(0);

    // Trigger 32 simultaneous voices (exceeding 24-voice cap) across voice/knob settings
    // Use xylophone (shortest 1.6s dry render) with 0 reverb for fast CI test execution while exercising voice stealing
    engine.setInstrument("xylophone");
    engine.setReverb(0);
    for (let m = 48; m < 80; m += 1) {
      engine.setAttack(m % 2 === 0 ? 0 : 0.15);
      engine.setDelay(m % 3 === 0 ? 0.15 : 0);
      engine.noteOn(m, 0.9);
    }

    // Voice stealing keeps active polyphony strictly <= 24
    expect(liveSources).toBeLessThanOrEqual(24);
    expect(maxConcurrentSources).toBeLessThanOrEqual(24);

    engine.releaseAll();
    expect(liveSources).toBe(0);
  });
});

describe("chaos arena 6 — corrupted loop storage fuzzing", () => {
  it("rejects garbage payloads and sanitizes out-of-bounds / NaN / duplicate fields", () => {
    const garbage: unknown[] = [
      null,
      undefined,
      42,
      "corrupted",
      [],
      {},
      { id: "   ", symbol: "C", notes: [{ pitch: 60, step: 0, length: 1 }] },
      { id: "x", symbol: "C", notes: [] },
      { id: "x", symbol: "C", notes: [{ pitch: Number.NaN, step: 0, length: 1 }] },
      { id: "x", symbol: "C", notes: ["not-an-object", null] },
    ];
    for (const bad of garbage) {
      expect(sanitizeSavedLoop(bad)).toBeNull();
    }

    const dirty = sanitizeSavedLoop({
      id: "  loop-1  ",
      symbol: "   ",
      name: 12345,
      bpm: -500,
      instrument: "bagpipes",
      createdAt: Number.NaN,
      notes: [
        { pitch: 999, step: -12, length: 0 },
        { pitch: 999, step: -12, length: 6 }, // duplicate cell -> longer wins
        { pitch: 5, step: 254, length: 99 }, // clamped to step 254, length 2, pitch 24
        { pitch: Number.NaN, step: 4, length: 2 }, // dropped
      ],
    });

    expect(dirty).not.toBeNull();
    expect(dirty?.id).toBe("loop-1");
    expect(dirty?.symbol).toBe("custom");
    expect(dirty?.name).toBe("unclassified");
    expect(dirty?.bpm).toBe(MIN_BPM);
    expect(dirty?.instrument).toBeUndefined();
    expect(dirty?.createdAt).toBe(0);
    expect(dirty?.notes).toEqual([
      { pitch: 108, step: 0, length: 6 },
      { pitch: 24, step: 254, length: 2 },
    ]);

    // Backward-compatible expression preservation & clamping on saved loops + overlay/rescale/move/resize
    const withExpr = sanitizeSavedLoop({
      id: "expr-1",
      symbol: "Cmaj7",
      name: "major seventh",
      bpm: 104,
      instrument: "rhodes",
      attack: 1.8,
      delay: -0.4,
      volume: 0.75,
      createdAt: 100,
      notes: [
        { pitch: 60, step: 0, length: 4, attack: 0.45, delay: 0.3, volume: 0.9 },
        { pitch: 64, step: 4, length: 4, attack: Number.NaN, volume: -2 },
      ],
    });
    expect(withExpr?.attack).toBe(1);
    expect(withExpr?.delay).toBe(0);
    expect(withExpr?.volume).toBe(0.75);
    expect(withExpr?.notes).toEqual([
      { pitch: 60, step: 0, length: 4, attack: 0.45, delay: 0.3, volume: 0.9 },
      { pitch: 64, step: 4, length: 4, volume: 0 },
    ]);

    const overlaid = overlayNotes(
      [{ pitch: 60, step: 0, length: 2, attack: 0.5, delay: 0.25, volume: 0.9 }],
      [{ pitch: 60, step: 0, length: 6 }],
    );
    expect(overlaid).toEqual([
      { pitch: 60, step: 0, length: 6, attack: 0.5, delay: 0.25, volume: 0.9 },
    ]);

    const moved = moveNote(overlaid, 60, 0, 62, 4, 64);
    const resized = resizeNote(moved, 62, 4, 8, 64);
    const rescaled = rescalePattern(rescalePattern(resized, 1, 4), 4, 1);
    expect(rescaled).toEqual([
      { pitch: 62, step: 4, length: 8, attack: 0.5, delay: 0.25, volume: 0.9 },
    ]);
  });
});

describe("chaos arena 7 — layout, window, and colour boundary fuzzing", () => {
  it("handles zero/tiny/huge dimensions and malformed colour inputs without NaNs", () => {
    for (const h of [0, 1, 7, 358, 4096]) {
      const bands = rowBands(13, h);
      expect(bands).toHaveLength(13);
      for (const b of bands) {
        expect(Number.isFinite(b.top)).toBe(true);
        expect(Number.isFinite(b.height)).toBe(true);
      }
      const row = rowAtY(-50, 13, h);
      expect(Number.isFinite(row)).toBe(true);
    }

    const keys = keyboardLayout(clampWindowStart(-999), 0, 0);
    for (const k of keys) {
      const box = lerpBox(k, Number.NaN);
      expect(Number.isFinite(box.left)).toBe(true);
      expect(Number.isFinite(box.width)).toBe(true);
    }

    expect(mixColor("not-a-color", "#6fb4ce", 0.5)).toMatch(/^rgba\(/);
  });
});
