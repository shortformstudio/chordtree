import {
  BLACK_HEIGHT_RATIO,
  BLACK_WIDTH_RATIO,
  keyboardLayout,
  lerpBox,
  pitchLabels,
  type KeyGeometry,
} from "@/lib/music/keyboardLayout";
import { isBlackKey, windowNotes } from "@/lib/music/pitch";

const WIDTH = 900;
const HEIGHT = 400;
const NATURALS = 8;
const NATURAL_H = HEIGHT / NATURALS;

function byMidi(layout: KeyGeometry[], midi: number): KeyGeometry {
  const key = layout.find((k) => k.midi === midi);
  if (!key) throw new Error(`no key for midi ${midi}`);
  return key;
}

function naturals(layout: KeyGeometry[]): KeyGeometry[] {
  return layout.filter((k) => !k.black);
}

function accidentals(layout: KeyGeometry[]): KeyGeometry[] {
  return layout.filter((k) => k.black);
}

describe("grid view — time across, pitch climbing the frame", () => {
  const layout = keyboardLayout(60, WIDTH, HEIGHT);

  it("spans 13 equal rows with the low pitch at the bottom", () => {
    expect(layout).toHaveLength(13);
    const rowHeight = HEIGHT / 13;
    layout.forEach((key, column) => {
      expect(key.grid.left).toBe(0);
      expect(key.grid.width).toBe(WIDTH);
      expect(key.grid.height).toBeCloseTo(rowHeight, 6);
      expect(key.grid.top).toBeCloseTo((12 - column) * rowHeight, 6);
    });

    const lowest = layout[0];
    const highest = layout[layout.length - 1];
    expect(lowest.grid.top + lowest.grid.height).toBeCloseTo(HEIGHT, 6);
    expect(highest.grid.top).toBeCloseTo(0, 6);
  });

  it("puts every pitch on its own row, ascending", () => {
    for (let i = 1; i < layout.length; i += 1) {
      expect(layout[i].midi).toBeGreaterThan(layout[i - 1].midi);
      expect(layout[i].grid.top).toBeLessThan(layout[i - 1].grid.top);
    }
  });
});

describe("piano view — natural keys across the frame", () => {
  const layout = keyboardLayout(60, WIDTH, HEIGHT);

  it("thickens the naturals into full-width bars covering the whole frame", () => {
    const white = naturals(layout);
    expect(white).toHaveLength(NATURALS);

    white.forEach((key, index) => {
      expect(key.piano.left).toBe(0);
      expect(key.piano.width).toBe(WIDTH);
      expect(key.piano.height).toBeCloseTo(NATURAL_H, 6);
      expect(key.piano.height).toBeGreaterThan(key.grid.height);
      // lowest natural holds the bottom edge, highest the top edge
      expect(key.piano.top).toBeCloseTo((NATURALS - 1 - index) * NATURAL_H, 6);
    });

    const lowest = white[0];
    expect(lowest.piano.top + lowest.piano.height).toBeCloseTo(HEIGHT, 6);
    expect(white[NATURALS - 1].piano.top).toBeCloseTo(0, 6);

    // no gaps or overlaps between neighbouring naturals
    for (let i = 1; i < white.length; i += 1) {
      expect(white[i].piano.top + white[i].piano.height).toBeCloseTo(
        white[i - 1].piano.top,
        6,
      );
    }
  });

  it("narrows the accidentals and lifts them to the right edge", () => {
    const black = accidentals(layout);
    expect(black).toHaveLength(5);

    for (const key of black) {
      expect(key.piano.width).toBeCloseTo(WIDTH * BLACK_WIDTH_RATIO, 6);
      expect(key.piano.left).toBeCloseTo(WIDTH - WIDTH * BLACK_WIDTH_RATIO, 6);
      expect(key.piano.height).toBeCloseTo(NATURAL_H * BLACK_HEIGHT_RATIO, 6);
      // they stop filling the frame
      expect(key.piano.width).toBeLessThan(key.grid.width);
      expect(key.piano.left).toBeGreaterThan(key.grid.left);
    }
  });

  it("seats every accidental exactly on the seam between two naturals", () => {
    const white = naturals(layout);
    for (const key of accidentals(layout)) {
      const centre = key.piano.top + key.piano.height / 2;
      const seams = white.map((w) => w.piano.top);
      const hits = seams.filter((seam) => Math.abs(seam - centre) < 1e-6);
      expect(hits).toHaveLength(1);
      // the seam is interior, so both neighbours exist
      const seamIndex = seams.findIndex((seam) => Math.abs(seam - centre) < 1e-6);
      expect(seamIndex).toBeGreaterThanOrEqual(0);
      expect(seamIndex).toBeLessThan(white.length - 1);
    }
  });

  it("gives C#4 its own row on the grid and the C/D seam in the piano", () => {
    const rowHeight = HEIGHT / 13;
    const cSharp = byMidi(layout, 61);
    expect(cSharp.grid.top).toBeCloseTo((12 - 1) * rowHeight, 6);
    expect(cSharp.grid.left).toBe(0);

    const centre = cSharp.piano.top + cSharp.piano.height / 2;
    expect(centre).toBeCloseTo((NATURALS - 1) * NATURAL_H, 6);
    expect(cSharp.piano.left).toBeGreaterThan(0);
  });
});

describe("the morph between them", () => {
  const layout = keyboardLayout(60, WIDTH, HEIGHT);

  it("runs both endpoints through one interpolator", () => {
    for (const key of layout) {
      expect(lerpBox(key, 0)).toEqual(key.grid);
      expect(lerpBox(key, 1)).toEqual(key.piano);
    }
  });

  it("holds every key inside the frame at any slider position", () => {
    for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
      for (const key of layout) {
        const box = lerpBox(key, progress);
        expect(box.left).toBeGreaterThanOrEqual(-1e-6);
        expect(box.top).toBeGreaterThanOrEqual(-1e-6);
        expect(box.left + box.width).toBeLessThanOrEqual(WIDTH + 1e-6);
        expect(box.top + box.height).toBeLessThanOrEqual(HEIGHT + 1e-6);
      }
    }
  });

  it("does not let an accidental drift when the frame opens on a sharp", () => {
    for (const start of [21, 48, 60, 61, 63, 70, 84]) {
      const frame = keyboardLayout(start, WIDTH, HEIGHT);
      for (const key of frame) {
        const box = lerpBox(key, 1);
        expect(box.left).toBeGreaterThanOrEqual(-1e-6);
        expect(box.top).toBeGreaterThanOrEqual(-1e-6);
        expect(box.left + box.width).toBeLessThanOrEqual(WIDTH + 1e-6);
        expect(box.top + box.height).toBeLessThanOrEqual(HEIGHT + 1e-6);
      }
      // naturals still tile the full frame however it is aligned
      const white = naturals(frame);
      expect(white[0].piano.top + white[0].piano.height).toBeCloseTo(HEIGHT, 6);
      expect(white[white.length - 1].piano.top).toBeCloseTo(0, 6);
    }
  });
});

describe("pitch labels outside the frame", () => {
  it("labels every note in the frame", () => {
    const labels = pitchLabels(60, HEIGHT, 0);
    expect(labels).toHaveLength(windowNotes(60).length);
    expect(new Set(labels.map((l) => l.midi)).size).toBe(13);
  });

  it("keeps each label on its own row and inside the frame", () => {
    for (const progress of [0, 0.5, 1]) {
      const labels = pitchLabels(60, HEIGHT, progress);
      const centres = labels.map((l) => l.center);
      for (const centre of centres) {
        expect(centre).toBeGreaterThanOrEqual(0);
        expect(centre).toBeLessThanOrEqual(HEIGHT);
      }
      for (let i = 1; i < centres.length; i += 1) {
        expect(centres[i]).toBeLessThan(centres[i - 1]);
      }
      // rows never collide
      for (let i = 1; i < centres.length; i += 1) {
        expect(centres[i - 1] - centres[i]).toBeGreaterThan(10);
      }
    }
  });

  it("agrees with the keys about which pitches are sharp", () => {
    for (const label of pitchLabels(60, HEIGHT, 1)) {
      expect(label.black).toBe(isBlackKey(label.midi));
    }
  });
});

describe("the frame itself", () => {
  it("keeps 13 keys across every window position", () => {
    for (const start of [21, 36, 60, 72, 84]) {
      const layout = keyboardLayout(start, WIDTH, HEIGHT);
      expect(layout).toHaveLength(windowNotes(start).length);
      // one octave: seven or eight naturals depending on where it opens
      expect(naturals(layout).length + accidentals(layout).length).toBe(13);
      expect(naturals(layout).length).toBeGreaterThanOrEqual(7);
      expect(accidentals(layout).length).toBeGreaterThanOrEqual(5);
    }
  });

  it("agrees with the pitch table about which keys are sharp", () => {
    for (const key of keyboardLayout(60, WIDTH, HEIGHT)) {
      expect(key.black).toBe(isBlackKey(key.midi));
    }
  });
});
