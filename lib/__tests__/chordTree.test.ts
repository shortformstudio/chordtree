import { analyzeHarmonicTree, computeDissonance } from "@/lib/music/chordTree";
import { totalSteps, type PatternNote } from "@/lib/music/sequencer";

describe("deep harmonic / dissonance / chord tree engine", () => {
  it("returns a clean awaiting state on an empty grid", () => {
    const res = analyzeHarmonicTree([], 1, 60);
    expect(res.empty).toBe(true);
    expect(res.variations).toHaveLength(1);
    expect(res.variations[0].notes).toEqual([]);
  });

  it("ranks tritone/semitone clusters significantly more dissonant than pure fifths", () => {
    const fifth: PatternNote[] = [
      { pitch: 60, step: 0, length: 8 },
      { pitch: 67, step: 0, length: 8 },
    ];
    const cluster: PatternNote[] = [
      { pitch: 60, step: 0, length: 8 },
      { pitch: 61, step: 0, length: 8 },
      { pitch: 66, step: 0, length: 8 },
    ];
    const dFifth = computeDissonance(fifth, 64);
    const dCluster = computeDissonance(cluster, 64);
    expect(dFifth.dissonance).toBeLessThan(0.15);
    expect(dCluster.dissonance).toBeGreaterThan(0.65);
    expect(dFifth.intervals).toContain("P5");
  });

  it("extracts fundamentals, chord tree nodes, and 6 distinct valid variations inside the window compass", () => {
    const seed: PatternNote[] = [
      { pitch: 60, step: 0, length: 8 },  // m1: C
      { pitch: 64, step: 0, length: 8 },
      { pitch: 65, step: 16, length: 8 }, // m2: F
      { pitch: 69, step: 16, length: 8 },
      { pitch: 67, step: 32, length: 8 }, // m3: G
      { pitch: 71, step: 32, length: 8 },
      { pitch: 60, step: 48, length: 8 }, // m4: C
      { pitch: 67, step: 48, length: 8 },
    ];

    const tree = analyzeHarmonicTree(seed, 1, 60);
    expect(tree.empty).toBe(false);
    expect(tree.tonicName).toBe("C");
    expect(tree.fundamentalLabel).toBe("C4");
    expect(tree.fundamentalHz).toBeCloseTo(261.6, 0);
    expect(tree.treeNodes.length).toBe(4);
    expect(tree.variations).toHaveLength(7); // seed + 6 swipeable variations

    const steps = totalSteps(1);
    for (let i = 1; i < tree.variations.length; i += 1) {
      const v = tree.variations[i];
      expect(v.notes.length).toBeGreaterThan(0);
      for (const n of v.notes) {
        expect(n.pitch).toBeGreaterThanOrEqual(60);
        expect(n.pitch).toBeLessThanOrEqual(72);
        expect(n.step).toBeGreaterThanOrEqual(0);
        expect(n.step + n.length).toBeLessThanOrEqual(steps);
      }
    }

    // Tritone spice variation increases dissonance relative to pure diatonic seed
    const tritoneVar = tree.variations.find((v) => v.id === "tritone-spice");
    expect(tritoneVar).toBeDefined();
    expect((tritoneVar?.dissonancePct ?? 0)).toBeGreaterThan(tree.dissonancePct);
  });
});
