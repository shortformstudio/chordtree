import { bandAt, divisionLine, measurePlan, naturalLetters, rowAtY, rowBands, staffRows } from "@/lib/music/staff";
import { isBlackKey, windowNotes } from "@/lib/music/pitch";
import { totalSteps, type Resolution } from "@/lib/music/sequencer";

const HEIGHT = 400;

describe("the letters beside the staff", () => {
  it("names only the naturals, in lowercase a to g", () => {
    const letters = naturalLetters(60);
    expect(letters).toHaveLength(windowNotes(60).filter((m) => !isBlackKey(m)).length);
    for (const letter of letters) expect(letter).toMatch(/^[a-g]$/);
    expect(letters).toEqual(["c", "d", "e", "f", "g", "a", "b", "c"]);
  });

  it("follows the window, so shifting the frame shifts the letters", () => {
    expect(naturalLetters(61)[0]).toBe("d");
    expect(naturalLetters(72)[0]).toBe("c");
    expect(naturalLetters(72)[1]).toBe("d");
  });

  it("gives the gutter one letter per natural row", () => {
    const rows = staffRows(60, HEIGHT).filter((row) => !row.black);
    expect(naturalLetters(60)).toHaveLength(rows.length);
  });
});

describe("lines and spaces", () => {
  const rows = staffRows(60, HEIGHT);
  const naturals = rows.filter((row) => !row.black);
  const accidentals = rows.filter((row) => row.black);

  it("holds every pitch in the frame", () => {
    expect(rows).toHaveLength(13);
    expect(naturals).toHaveLength(8);
    expect(accidentals).toHaveLength(5);
  });

  it("alternates line and space up the staff", () => {
    naturals.forEach((row, index) => {
      expect(row.onLine).toBe(index % 2 === 0);
      expect(row.index).toBe(index);
    });
    expect(naturals.filter((row) => row.onLine)).toHaveLength(4);
    expect(naturals.filter((row) => !row.onLine)).toHaveLength(4);
  });

  it("leaves the accidentals out of the lines — they keep to the bands", () => {
    for (const row of accidentals) {
      expect(row.onLine).toBe(false);
      expect(row.black).toBe(true);
      expect(isBlackKey(row.midi)).toBe(true);
    }
    expect(accidentals.map((row) => row.index)).toEqual([0, 1, 2, 3, 4]);
  });

  it("puts low pitch low and every row inside the frame", () => {
    for (let i = 1; i < rows.length; i += 1) {
      expect(rows[i].midi).toBeGreaterThan(rows[i - 1].midi);
      expect(rows[i].center).toBeLessThan(rows[i - 1].center);
    }
    for (const row of rows) {
      expect(row.center).toBeGreaterThanOrEqual(0);
      expect(row.center).toBeLessThanOrEqual(HEIGHT);
    }
  });

  it("keeps a natural's letter on the row that draws it", () => {
    const labels = staffRows(60, HEIGHT).filter((row) => !row.black);
    expect(labels[0].midi % 12).toBe(0); // starts on c
    expect(labels[0].onLine).toBe(true); // on the bottom line
    expect(labels[1].onLine).toBe(false); // d sits in the space above it
  });
});

describe("measures", () => {
  it("cuts a beat into the chosen division", () => {
    expect(measurePlan(1)).toEqual({ stepsPerBeat: 4, beatEvery: 4, barEvery: 16 });
    expect(measurePlan(2)).toEqual({ stepsPerBeat: 8, beatEvery: 8, barEvery: 32 });
    expect(measurePlan(4)).toEqual({ stepsPerBeat: 16, beatEvery: 16, barEvery: 64 });
  });

  it("spans exactly four measures across the whole loop", () => {
    for (const resolution of [1, 2, 4] as Resolution[]) {
      expect(totalSteps(resolution)).toBe(measurePlan(resolution).barEvery * 4);
    }
  });

  it("keeps four beats to a measure whatever the resolution", () => {
    for (const resolution of [1, 2, 4] as Resolution[]) {
      const plan = measurePlan(resolution);
      expect(plan.barEvery / plan.beatEvery).toBe(4);
    }
  });

  it("holds up against a silly resolution from the caller", () => {
    expect(measurePlan(0).stepsPerBeat).toBe(4);
    expect(measurePlan(Number.NaN).stepsPerBeat).toBe(4);
  });
});

describe("division lines stay crisp at every zoom", () => {
  it("starts at the edge and lands exactly on the far edge", () => {
    for (const width of [874, 906, 436, 100]) {
      for (const count of [4, 8, 16, 32, 64]) {
        expect(divisionLine(0, count, width)).toBe(0);
        expect(divisionLine(count, count, width)).toBe(width);
      }
    }
  });

  it("always returns whole pixels, never drifting fractions", () => {
    const width = 873;
    for (let i = 0; i <= 7; i += 1) {
      const x = divisionLine(i, 7, width);
      expect(Number.isInteger(x)).toBe(true);
    }
  });

  it("keeps every column within a pixel of its neighbours", () => {
    for (const count of [4, 8, 16, 32, 64]) {
      const width = 873;
      const gaps: number[] = [];
      for (let i = 1; i <= count; i += 1) {
        gaps.push(divisionLine(i, count, width) - divisionLine(i - 1, count, width));
      }
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
    }
  });

  it("clamps instead of running off the frame", () => {
    expect(divisionLine(-3, 8, 400)).toBe(0);
    expect(divisionLine(99, 8, 400)).toBe(400);
    expect(divisionLine(4, 0, 400)).toBe(0);
    expect(divisionLine(4, 8, 0)).toBe(0);
  });
});

describe("even rows", () => {
  it("cuts the frame into bands that share their edges", () => {
    for (const height of [400, 391, 97, 1]) {
      const bands = rowBands(25, height);
      expect(bands).toHaveLength(25);
      expect(bands[0].top).toBe(0);
      const last = bands[bands.length - 1];
      expect(last.top + last.height).toBe(height);
      for (let i = 1; i < bands.length; i += 1) {
        // an edge is shared, so there is no hairline gap and no overlap
        expect(bands[i].top).toBe(bands[i - 1].top + bands[i - 1].height);
      }
    }
  });

  it("keeps neighbouring rows within a pixel of each other", () => {
    for (const height of [400, 391, 97]) {
      const heights = rowBands(25, height).map((band) => band.height);
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
    }
  });

  it("reads low pitch from the bottom of the staff", () => {
    expect(bandAt(0, 25, 400).top).toBeGreaterThan(bandAt(24, 25, 400).top);
    expect(bandAt(24, 25, 400).top).toBe(0);
    expect(bandAt(0, 25, 400).top + bandAt(0, 25, 400).height).toBe(400);
  });

  it("maps a y back to the row it points at", () => {
    for (let column = 0; column < 25; column += 1) {
      const band = bandAt(column, 25, 400);
      expect(rowAtY(band.top + band.height / 2, 25, 400)).toBe(column);
    }
    expect(rowAtY(-20, 25, 400)).toBe(24); // above the top → highest pitch
    expect(rowAtY(10000, 25, 400)).toBe(0); // below the floor → lowest pitch
  });

  it("holds up against a silly frame from the caller", () => {
    expect(rowBands(0, 400)).toEqual([]);
    expect(rowAtY(50, 0, 400)).toBe(0);
    expect(bandAt(3, 0, 400)).toEqual({ top: 0, height: 0 });
  });

  it("gives every staff row a band that tiles the frame", () => {
    const rows = staffRows(60, 391);
    expect(rows).toHaveLength(13);
    expect(rows[0].top + rows[0].height).toBe(391); // lowest pitch sits on the floor
    expect(rows[rows.length - 1].top).toBe(0); // highest pitch on the ceiling
    for (let i = 1; i < rows.length; i += 1) {
      expect(rows[i].top + rows[i].height).toBe(rows[i - 1].top);
    }
  });
});
