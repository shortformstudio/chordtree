import {
  addNote,
  clampBpm,
  clampLength,
  clampStep,
  DEFAULT_BPM,
  findSpanningNote,
  MAX_BPM,
  MIN_BPM,
  moveNote,
  moveNoteSet,
  noteKey,
  notesSoundingAt,
  notesStartingAt,
  removeNote,
  resizeNote,
  sortNotes,
  stepDurationMs,
  toggleNote,
  transposePattern,
  type PatternNote,
} from "@/lib/music/sequencer";

describe("tempo", () => {
  it("treats a step as a sixteenth", () => {
    expect(stepDurationMs(120)).toBe(125);
    expect(stepDurationMs(60)).toBe(250);
  });

  it("clamps the tempo range", () => {
    expect(clampBpm(10)).toBe(MIN_BPM);
    expect(clampBpm(999)).toBe(MAX_BPM);
    expect(clampBpm(Number.NaN)).toBe(DEFAULT_BPM);
    expect(clampBpm(97.6)).toBe(98);
  });
});

describe("placing notes", () => {
  it("adds a one-step note", () => {
    const notes = addNote([], 60, 3);
    expect(notes).toEqual([{ pitch: 60, step: 3, length: 1 }]);
    expect(noteKey(notes[0])).toBe("60:3");
  });

  it("replaces a note on the same cell", () => {
    const once = addNote([], 60, 3, 1);
    const twice = addNote(once, 60, 3, 4);
    expect(twice).toHaveLength(1);
    expect(twice[0].length).toBe(4);
  });

  it("toggles a cell on and off", () => {
    const placed = toggleNote([], 64, 7);
    expect(placed).toHaveLength(1);
    const lifted = toggleNote(placed, 64, 7);
    expect(lifted).toHaveLength(0);
  });

  it("removes only the matching note", () => {
    const notes = addNote(addNote([], 60, 0), 67, 0);
    const left = removeNote(notes, 60, 0);
    expect(left).toEqual([{ pitch: 67, step: 0, length: 1 }]);
  });

  it("keeps lengths inside the loop", () => {
    expect(clampLength(99, 0)).toBe(16);
    expect(clampLength(8, 14)).toBe(2);
    expect(clampLength(0, 4)).toBe(1);
  });

  it("clamps steps to the sixteen-step loop", () => {
    expect(clampStep(-3)).toBe(0);
    expect(clampStep(99)).toBe(15);
  });
});

describe("reading the loop", () => {
  const pattern: PatternNote[] = [
    { pitch: 60, step: 0, length: 4 },
    { pitch: 64, step: 2, length: 1 },
    { pitch: 67, step: 2, length: 2 },
  ];

  it("finds notes that begin on a step", () => {
    expect(notesStartingAt(pattern, 0)).toHaveLength(1);
    expect(notesStartingAt(pattern, 2)).toHaveLength(2);
    expect(notesStartingAt(pattern, 5)).toHaveLength(0);
  });

  it("finds notes still sounding through a step", () => {
    expect(notesSoundingAt(pattern, 3).map((n) => n.pitch)).toEqual([60, 67]);
    expect(notesSoundingAt(pattern, 4)).toHaveLength(0);
    expect(findSpanningNote(pattern, 60, 2)?.pitch).toBe(60);
  });

  it("orders notes by time then pitch", () => {
    const sorted = sortNotes([
      { pitch: 67, step: 2, length: 1 },
      { pitch: 60, step: 0, length: 1 },
      { pitch: 64, step: 2, length: 1 },
    ]);
    expect(sorted.map(noteKey)).toEqual(["60:0", "64:2", "67:2"]);
  });

  it("resizes one note without disturbing the rest", () => {
    const resized = resizeNote(pattern, 60, 0, 8);
    expect(resized[0].length).toBe(8);
    expect(resized[1]).toEqual(pattern[1]);
  });

  it("moves a whole voicing", () => {
    const up = transposePattern(pattern, 12);
    expect(up.map((n) => n.pitch)).toEqual([72, 76, 79]);
  });
});


describe("dragging a block", () => {
  const pattern: PatternNote[] = [
    { pitch: 60, step: 0, length: 4 },
    { pitch: 64, step: 8, length: 2 },
  ];

  it("carries the block to a new cell", () => {
    const moved = moveNote(pattern, 60, 0, 62, 4);
    expect(moved).toHaveLength(2);
    expect(moved.find((n) => n.pitch === 62 && n.step === 4)).toEqual({
      pitch: 62,
      step: 4,
      length: 4,
    });
    expect(moved.find((n) => n.pitch === 60 && n.step === 0)).toBeUndefined();
    expect(moved[1]).toEqual(pattern[1]);
  });

  it("keeps the length, clamped to what the loop still holds", () => {
    const moved = moveNote(pattern, 60, 0, 67, 14);
    expect(moved.find((n) => n.pitch === 67)?.length).toBe(2);
  });

  it("replaces whatever is sitting on the target cell", () => {
    const moved = moveNote(pattern, 60, 0, 64, 8);
    expect(moved).toHaveLength(1);
    expect(moved[0]).toEqual({ pitch: 64, step: 8, length: 4 });
  });

  it("clamps a step outside the loop", () => {
    const moved = moveNote(pattern, 60, 0, 61, 999, 16);
    expect(moved.find((n) => n.pitch === 61)?.step).toBe(15);
  });

  it("leaves the pattern alone when the block is not there", () => {
    expect(moveNote(pattern, 99, 0, 60, 4)).toEqual(pattern);
  });

  it("leaves the pattern alone when it lands back on itself", () => {
    expect(moveNote(pattern, 60, 0, 60, 0)).toEqual(pattern);
  });
});


describe("dragging a whole selection", () => {
  const pattern: PatternNote[] = [
    { pitch: 60, step: 0, length: 2 },
    { pitch: 64, step: 4, length: 2 },
    { pitch: 67, step: 8, length: 4 },
    { pitch: 72, step: 12, length: 1 },
  ];
  const bounds = { low: 48, high: 84 };
  const group = [pattern[0], pattern[1]];

  it("carries every selected note by the same delta", () => {
    const { pattern: next, moved } = moveNoteSet(pattern, group, 2, 4, 16, bounds);
    expect(moved).toHaveLength(2);
    expect(moved.map(noteKey)).toEqual(["62:4", "66:8"]);
    expect(next).toHaveLength(4);
    expect(next.find((n) => n.pitch === 60 && n.step === 0)).toBeUndefined();
    // the notes that were not selected did not stir
    expect(next).toContainEqual(pattern[2]);
    expect(next).toContainEqual(pattern[3]);
  });

  it("keeps each note's length and clamps it to the loop", () => {
    const { moved } = moveNoteSet(pattern, [pattern[2]], 0, 6, 16, bounds);
    expect(moved).toEqual([{ pitch: 67, step: 14, length: 2 }]);
  });

  it("leaves a note behind when the move would leave the loop", () => {
    const { pattern: next, moved } = moveNoteSet(pattern, [pattern[3]], 0, 9, 16, bounds);
    expect(moved).toHaveLength(0);
    expect(next).toContainEqual(pattern[3]);
  });

  it("leaves a note behind when it would fall outside the frame", () => {
    const { moved } = moveNoteSet(pattern, [pattern[0]], -20, 0, 16, bounds);
    expect(moved).toHaveLength(0);
  });

  it("never lets a group land on a note that stayed put", () => {
    // moving onto pattern[2]'s cell would overwrite it — the group stops short
    const { pattern: next, moved } = moveNoteSet(pattern, [pattern[1]], 3, 4, 16, bounds);
    expect(moved).toHaveLength(0);
    expect(next).toContainEqual(pattern[2]);
    expect(next).toContainEqual(pattern[1]);
  });

  it("reports only what actually arrived", () => {
    const { moved } = moveNoteSet(pattern, group, 1, 1, 16, bounds);
    expect(moved.map(noteKey)).toEqual(["61:1", "65:5"]);
  });
});
