import {
  clampWindowStart,
  isBlackKey,
  MIDI_MAX,
  MIDI_MIN,
  midiToFreq,
  noteLabel,
  shiftWindowByOctaves,
  centerWindowOn,
  DEFAULT_WINDOW_START,
  WINDOW_COLUMNS,
  WINDOW_SCROLL,
  WINDOW_SEMITONES,
  whiteKeyCount,
  windowNotes,
} from "@/lib/music/pitch";

describe("the octave frame", () => {
  it("holds 13 semitones, C to C", () => {
    const notes = windowNotes(60);
    expect(notes).toHaveLength(WINDOW_COLUMNS);
    expect(notes[0]).toBe(60);
    expect(notes[notes.length - 1]).toBe(60 + WINDOW_SEMITONES);
  });

  it("counts 8 white keys across one octave", () => {
    expect(whiteKeyCount(60)).toBe(8);
    expect(whiteKeyCount(72)).toBe(8);
  });

  it("travels an octave and a half either side of where it began", () => {
    const low = DEFAULT_WINDOW_START - WINDOW_SCROLL;
    const high = DEFAULT_WINDOW_START + WINDOW_SCROLL;
    expect(clampWindowStart(low)).toBe(low);
    expect(clampWindowStart(high)).toBe(high);
    expect(clampWindowStart(low - 40)).toBe(low);
    expect(clampWindowStart(high + 40)).toBe(high);
    expect(clampWindowStart(60.4)).toBe(60);
    // the travel always sits inside the compass
    expect(low).toBeGreaterThanOrEqual(MIDI_MIN);
    expect(high + WINDOW_SEMITONES).toBeLessThanOrEqual(MIDI_MAX);
  });

  it("shifts by whole octaves and stops at the ends of the travel", () => {
    expect(shiftWindowByOctaves(60, 1)).toBe(72);
    expect(shiftWindowByOctaves(60, -1)).toBe(48);
    expect(shiftWindowByOctaves(60, 4)).toBe(DEFAULT_WINDOW_START + WINDOW_SCROLL);
    expect(shiftWindowByOctaves(60, -4)).toBe(DEFAULT_WINDOW_START - WINDOW_SCROLL);
  });

  it("centres on a pitch for loading a saved chord", () => {
    expect(centerWindowOn(72)).toBe(66);
    expect(clampWindowStart(centerWindowOn(21))).toBe(DEFAULT_WINDOW_START - WINDOW_SCROLL);
  });
});

describe("pitch naming", () => {
  it("reads scientific notation", () => {
    expect(noteLabel(60)).toBe("C4");
    expect(noteLabel(69)).toBe("A4");
    expect(noteLabel(21)).toBe("A0");
    expect(noteLabel(108)).toBe("C8");
  });

  it("knows the sharps", () => {
    expect(isBlackKey(61)).toBe(true);
    expect(isBlackKey(60)).toBe(false);
    expect(isBlackKey(66)).toBe(true);
    expect(isBlackKey(64)).toBe(false);
  });

  it("tunes A4 to 440", () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 5);
    expect(midiToFreq(60)).toBeCloseTo(261.6256, 3);
  });
});
