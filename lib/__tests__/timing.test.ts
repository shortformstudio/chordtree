import {
  addNote,
  alignViewStart,
  clampLength,
  clampStep,
  fittingLoopBeats,
  nextStep,
  RESOLUTIONS,
  stepDurationMs,
  totalSteps,
  totalStepsFor,
  visibleSteps,
  ZOOMS,
} from "@/lib/music/sequencer";

describe("timing resolution", () => {
  it("holds four measures of four beats whatever the division", () => {
    expect(totalSteps(1)).toBe(64);
    expect(totalSteps(2)).toBe(128);
    expect(totalSteps(4)).toBe(256);
    for (const resolution of RESOLUTIONS) {
      expect(totalSteps(resolution)).toBe(64 * resolution);
    }
  });

  it("shortens the step as the division gets finer", () => {
    expect(stepDurationMs(120, 1)).toBe(125);
    expect(stepDurationMs(120, 2)).toBe(62.5);
    expect(stepDurationMs(120, 4)).toBe(31.25);
    for (const resolution of RESOLUTIONS) {
      expect(stepDurationMs(96, resolution) * totalSteps(resolution)).toBeCloseTo(
        16 * (60000 / 96),
        3,
      );
    }
  });

  it("clamps steps and lengths to the resolution actually in use", () => {
    expect(clampStep(999, totalSteps(1))).toBe(63);
    expect(clampStep(999, totalSteps(2))).toBe(127);
    expect(clampStep(40, totalSteps(4))).toBe(40); // 40 fits the fine loop

    expect(clampLength(60, 14, 16)).toBe(2);
    expect(clampLength(60, 14, 32)).toBe(18);

    expect(nextStep(15, 16)).toBe(0);
    expect(nextStep(31, 32)).toBe(0);
    expect(nextStep(63, 64)).toBe(0);
  });

  it("places notes on a finer grid when the resolution rises", () => {
    const dense = addNote([], 60, 70, 4, totalSteps(2));
    expect(dense).toEqual([{ pitch: 60, step: 70, length: 4 }]);
    expect(dense[0].step).toBeGreaterThan(totalSteps(1) - 1); // unreachable on a coarse grid

    const coarse = addNote([], 60, 90, 4, totalSteps(1));
    expect(coarse[0].step).toBe(63); // beyond a sixteenth grid, pulled back

    // a note that runs off the end of the loop is trimmed to fit
    const tight = addNote([], 60, 126, 8, totalSteps(2));
    expect(tight[0].length).toBe(2);
  });
});

describe("zoom", () => {
  it("shows more of the loop as you zoom out", () => {
    expect(visibleSteps(32, 1)).toBe(32);
    expect(visibleSteps(32, 2)).toBe(16);
    expect(visibleSteps(32, 4)).toBe(8);
    expect(visibleSteps(16, 4)).toBe(4);
  });

  it("never shows fewer than four steps or more than the loop", () => {
    for (const zoom of ZOOMS) {
      expect(visibleSteps(4, zoom)).toBeGreaterThanOrEqual(4);
      expect(visibleSteps(32, zoom)).toBeLessThanOrEqual(32);
    }
  });

  it("widens the columns as the view zooms in", () => {
    const frameWidth = 640;
    const at1x = frameWidth / visibleSteps(32, 1);
    const at4x = frameWidth / visibleSteps(32, 4);
    expect(at4x).toBeGreaterThan(at1x * 3);
  });
});

describe("following the playhead", () => {
  it("leaves the window alone while the cursor is inside it", () => {
    expect(alignViewStart(5, 0, 8, 32)).toBe(0);
    expect(alignViewStart(7, 0, 8, 32)).toBe(0);
    expect(alignViewStart(10, 8, 8, 32)).toBe(8);
    expect(alignViewStart(10, 0, 8, 32)).toBe(3); // outside — pans to reach it
  });

  it("pans once when the cursor steps out to the right", () => {
    expect(alignViewStart(8, 0, 8, 32)).toBe(1);
    expect(alignViewStart(20, 0, 8, 32)).toBe(13);
  });

  it("pans back when the cursor steps out to the left", () => {
    expect(alignViewStart(4, 8, 8, 32)).toBe(4);
    expect(alignViewStart(0, 16, 8, 32)).toBe(0);
  });

  it("stays inside the loop at both ends", () => {
    const steps = 32;
    const visible = 8;
    for (const cursor of [0, 1, 16, 30, 31]) {
      const start = alignViewStart(cursor, 0, visible, steps);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(start).toBeLessThanOrEqual(steps - visible);
      expect(cursor).toBeGreaterThanOrEqual(start);
      expect(cursor).toBeLessThan(start + visible);
    }
  });
});

describe("loop length selector", () => {
  it("sizes the grid from 4 to 32 beats at every division", () => {
    expect(totalStepsFor(4, 1)).toBe(16);
    expect(totalStepsFor(8, 1)).toBe(32);
    expect(totalStepsFor(16, 1)).toBe(64);
    expect(totalStepsFor(32, 1)).toBe(128);
    expect(totalStepsFor(16, 2)).toBe(128);
    expect(totalStepsFor(32, 4)).toBe(512);
    // the classic four-measure loop is exactly 16 beats
    expect(totalSteps(1)).toBe(totalStepsFor(16, 1));
  });

  it("holds a whole number of beats in every pick", () => {
    for (const beats of [4, 8, 16, 32]) {
      for (const resolution of RESOLUTIONS) {
        expect(totalStepsFor(beats, resolution)).toBe(beats * 4 * resolution);
      }
    }
  });

  it("keeps the current loop when it still fits and grows when it does not", () => {
    expect(fittingLoopBeats(40, 1, 16)).toBe(16); // unchanged — 16 beats hold 64 steps
    expect(fittingLoopBeats(10, 1, 4)).toBe(4); // a 4-beat loop already holds it
    expect(fittingLoopBeats(80, 1, 16)).toBe(32); // must grow to hold 80 steps
    expect(fittingLoopBeats(300, 4, 4)).toBe(32); // even at the finest division it tops out
  });
});
