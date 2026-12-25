import {
  detectKey,
  detectPitchFromWaveform,
  estimateBpm,
  liveNoteSpan,
  overlayNotes,
  quantizePerformance,
  summarizePerformance,
  wrapStep,
  type PerformedNote,
} from "@/lib/music/analysis";

function sine(freq: number, sampleRate: number, length = 2048): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    out[i] = 0.5 * Math.sin((2 * Math.PI * freq * i) / sampleRate);
  }
  return out;
}

describe("pitch detection", () => {
  it("reads a pure tone as the nearest midi pitch", () => {
    const a4 = detectPitchFromWaveform(sine(440, 22050), 22050);
    expect(a4).not.toBeNull();
    expect(a4?.midi).toBe(69);
    expect(a4?.freq).toBeGreaterThan(420);
    expect(a4?.freq).toBeLessThan(460);

    const c4 = detectPitchFromWaveform(sine(261.63, 22050), 22050);
    expect(c4?.midi).toBe(60);
  });

  it("returns null for silence", () => {
    expect(detectPitchFromWaveform(new Float32Array(2048), 22050)).toBeNull();
  });

  it("works at 44.1 kHz phone capture rates", () => {
    const g4 = detectPitchFromWaveform(sine(392, 44100), 44100);
    expect(g4?.midi).toBe(67);
  });
});

describe("tempo estimation", () => {
  it("finds 120 bpm from half-second taps", () => {
    const onsets = Array.from({ length: 6 }, (_, i) => i * 500);
    expect(estimateBpm(onsets)).toBe(120);
  });

  it("finds 90 bpm from a slightly uneven tap", () => {
    const onsets = [0, 667, 1330, 2005, 2668, 3337];
    expect(Math.abs((estimateBpm(onsets) ?? 0) - 90)).toBeLessThanOrEqual(2);
  });

  it("returns null when there are not enough onsets", () => {
    expect(estimateBpm([])).toBeNull();
    expect(estimateBpm([100])).toBeNull();
  });
});

describe("key finding", () => {
  it("names a C major scale", () => {
    const key = detectKey([60, 62, 64, 65, 67, 69, 71, 72]);
    expect(key?.tonic).toBe(0);
    expect(key?.mode).toBe("major");
    expect(key?.name).toBe("C major");
  });

  it("names an A minor scale", () => {
    const key = detectKey([57, 59, 60, 62, 64, 65, 67, 69]);
    expect(key?.tonic).toBe(9);
    expect(key?.mode).toBe("minor");
    expect(key?.name).toBe("A minor");
  });

  it("returns null for an empty melody", () => {
    expect(detectKey([])).toBeNull();
  });
});

describe("transcribing a performance", () => {
  const performed: PerformedNote[] = [
    { midi: 60, startMs: 0, endMs: 500 },
    { midi: 64, startMs: 500, endMs: 750 },
    { midi: 67, startMs: 1000, endMs: 1250 },
  ];

  it("quantizes note starts and lengths onto the grid", () => {
    // 120 bpm, sixteenths: one step = 125 ms
    const notes = quantizePerformance(performed, 120, 1, 64);
    expect(notes).toContainEqual({ pitch: 60, step: 0, length: 4 });
    expect(notes).toContainEqual({ pitch: 64, step: 4, length: 2 });
    expect(notes).toContainEqual({ pitch: 67, step: 8, length: 2 });
  });

  it("wraps the timeline around the loop when given a reference step", () => {
    const notes = quantizePerformance(
      [{ midi: 69, startMs: 0, endMs: 125 }],
      120,
      1,
      64,
      60,
    );
    expect(notes[0]).toEqual({ pitch: 69, step: 60, length: 1 });
  });

  it("drops taps too short to be notes", () => {
    const notes = quantizePerformance([{ midi: 60, startMs: 0, endMs: 20 }], 120, 1, 64);
    expect(notes).toHaveLength(0);
  });

  it("overlays a new pass on top of the existing grid without losing it", () => {
    const base = [
      { pitch: 60, step: 0, length: 2 },
      { pitch: 62, step: 4, length: 1 },
    ];
    const additions = [
      { pitch: 60, step: 0, length: 4 },
      { pitch: 67, step: 8, length: 2 },
    ];
    const merged = overlayNotes(base, additions);
    expect(merged).toContainEqual({ pitch: 60, step: 0, length: 4 });
    expect(merged).toContainEqual({ pitch: 62, step: 4, length: 1 });
    expect(merged).toContainEqual({ pitch: 67, step: 8, length: 2 });
    expect(merged).toHaveLength(3);
  });

  it("summarizes key, cadence, meter and pulse", () => {
    const notes = [
      { pitch: 60, step: 0, length: 4 },
      { pitch: 64, step: 4, length: 4 },
      { pitch: 67, step: 8, length: 4 },
      { pitch: 60, step: 12, length: 4 },
    ];
    const summary = summarizePerformance(notes, 120, 1);
    expect(summary.key).toBe("C major");
    expect(summary.meter).toBe("4/4");
    expect(summary.pulse).toBe("16th");
    expect(summary.noteCount).toBe(4);
    expect(summary.cadence).toBe("authentic");
  });

  it("maps live in-flight notes immediately and stretches them in lockstep with final quantization", () => {
    expect(wrapStep(-2, 64)).toBe(62);
    expect(wrapStep(65, 64)).toBe(1);

    // 120 bpm, 16ths -> 125 ms per step: onset draws a 1-step block right away
    const onset = liveNoteSpan({ midi: 64, startMs: 250, endMs: 250 }, 120, 1, 64, 0);
    expect(onset).toEqual({ pitch: 64, step: 2, length: 1 });

    // holding the note stretches it step-by-step to the exact final quantized span
    const heldNote: PerformedNote = { midi: 64, startMs: 250, endMs: 750 };
    const stretched = liveNoteSpan(heldNote, 120, 1, 64, 0);
    const committed = quantizePerformance([heldNote], 120, 1, 64, 0);
    expect(stretched).toEqual({ pitch: 64, step: 2, length: 4 });
    expect(committed).toEqual([stretched]);
  });
});
