import {
  chromaFromSpectrum,
  CHORD_TEMPLATES,
  detectChord,
  detectChordFromChroma,
} from "@/lib/music/chords";

function chromaFor(weights: Record<number, number>): number[] {
  const chroma = new Array<number>(12).fill(0);
  for (const [pc, weight] of Object.entries(weights)) chroma[Number(pc)] = weight;
  return chroma;
}

describe("chord naming from sounding notes", () => {
  it("names a major triad", () => {
    const chord = detectChord([60, 64, 67]);
    expect(chord?.symbol).toBe("C");
    expect(chord?.quality).toBe("major");
    expect(chord?.name).toBe("C major");
    expect(chord?.pitchClasses).toEqual([0, 4, 7]);
  });

  it("names a minor triad", () => {
    const chord = detectChord([69, 72, 76]);
    expect(chord?.symbol).toBe("Am");
    expect(chord?.quality).toBe("minor");
  });

  it("reads an inversion as a slash chord", () => {
    const chord = detectChord([64, 67, 72]);
    expect(chord?.symbol).toBe("C/E");
    expect(chord?.isSlash).toBe(true);
    expect(chord?.bassName).toBe("E");
    expect(chord?.name).toBe("C major over E");
  });

  it("names sevenths", () => {
    expect(detectChord([60, 64, 67, 71])?.symbol).toBe("Cmaj7");
    expect(detectChord([67, 71, 74, 77])?.symbol).toBe("G7");
    expect(detectChord([62, 65, 69, 72])?.symbol).toBe("Dm7");
    expect(detectChord([71, 74, 77, 81])?.symbol).toBe("Bm7b5");
  });

  it("names a bare fifth as a power chord", () => {
    expect(detectChord([60, 67])?.symbol).toBe("C5");
  });

  it("returns null for a single pitch or silence", () => {
    expect(detectChord([60])).toBeNull();
    expect(detectChord([])).toBeNull();
    expect(detectChord([60, 72, 84])).toBeNull();
  });

  it("keeps every template's intervals inside an octave", () => {
    for (const template of CHORD_TEMPLATES) {
      for (const interval of template.intervals) {
        expect(interval).toBeGreaterThanOrEqual(0);
        expect(interval).toBeLessThan(12);
      }
    }
  });

  it("prefers the root in the bass when two names fit", () => {
    // A C6 and an Am7 share pitch classes; the bass decides
    const asC = detectChord([60, 64, 67, 69]);
    expect(asC?.symbol.startsWith("C")).toBe(true);

    const asA = detectChord([57, 60, 64, 67]);
    expect(asA?.symbol.startsWith("A")).toBe(true);
  });

  it("ignores duplicate pitches across octaves", () => {
    const chord = detectChord([48, 60, 64, 67, 72]);
    expect(chord?.symbol).toBe("C");
    expect(chord?.pitchClasses).toEqual([0, 4, 7]);
  });
});

describe("chord naming from the room", () => {
  it("finds C major in a clean chromagram", () => {
    const chord = detectChordFromChroma(chromaFor({ 0: 1, 4: 0.8, 7: 0.9 }));
    expect(chord?.symbol).toBe("C");
    expect(chord?.source).toBe("mic");
  });

  it("finds A minor from mic energy", () => {
    const chord = detectChordFromChroma(chromaFor({ 9: 0.9, 0: 0.7, 4: 0.65 }));
    expect(chord?.symbol).toBe("Am");
  });

  it("stays quiet on silence", () => {
    expect(detectChordFromChroma(new Array<number>(12).fill(0))).toBeNull();
    expect(detectChordFromChroma(new Array<number>(11).fill(0.2))).toBeNull();
  });
});

describe("spectrum folding", () => {
  it("places a middle C partial in pitch class 0", () => {
    const chroma = chromaFromSpectrum([1], [261.63]);
    expect(chroma[0]).toBeGreaterThan(0);
    expect(chroma.reduce((sum, value) => sum + value, 0)).toBeCloseTo(chroma[0], 6);
  });

  it("ignores energy outside the listening band", () => {
    const chroma = chromaFromSpectrum([1, 1], [20, 9000]);
    expect(chroma.reduce((sum, value) => sum + value, 0)).toBe(0);
  });

  it("folds a chord's partials into a nameable shape", () => {
    const hz = [261.63, 329.63, 392.0];
    const chroma = chromaFromSpectrum([1, 0.9, 0.8], hz);
    expect(detectChordFromChroma(chroma)?.symbol).toBe("C");
  });
});
