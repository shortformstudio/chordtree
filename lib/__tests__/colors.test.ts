import {
  KEY_BLACK_GRID,
  KEY_WHITE_GRID,
  colors,
  mixColor,
} from "@/constants/colors";

describe("mixColor", () => {
  it("returns the endpoints at the ends of the morph", () => {
    expect(mixColor(KEY_WHITE_GRID, colors.keyWhite, 0)).toBe(KEY_WHITE_GRID);
    expect(mixColor(KEY_BLACK_GRID, colors.keyBlack, 1)).toBe(colors.keyBlack);
  });

  it("lands halfway at 0.5", () => {
    expect(mixColor("#000000", "#ffffff", 0.5)).toBe("rgba(128, 128, 128, 1)");
  });

  it("carries the alpha channel through", () => {
    expect(mixColor("rgba(10, 20, 30, 0)", "rgba(10, 20, 30, 1)", 0.25)).toBe(
      "rgba(10, 20, 30, 0.25)",
    );
    expect(mixColor(KEY_WHITE_GRID, colors.keyWhite, 0)).toContain("0.012");
  });

  it("clamps a slider that runs past the ends", () => {
    expect(mixColor("#000000", "#ffffff", -4)).toBe("#000000");
    expect(mixColor("#000000", "#ffffff", 4)).toBe("#ffffff");
    expect(mixColor("#000000", "#ffffff", Number.NaN)).toBe("#000000");
  });

  it("matches the staff and piano key fills it exists to blend", () => {
    const staffToPiano = mixColor(KEY_WHITE_GRID, colors.keyWhite, 1);
    expect(staffToPiano).toBe(colors.keyWhite);
    const staffBlackToPiano = mixColor(KEY_BLACK_GRID, colors.keyBlack, 1);
    expect(staffBlackToPiano).toBe(colors.keyBlack);
  });

  it("never produces a malformed colour mid-morph", () => {
    for (const progress of [0.13, 0.5, 0.77]) {
      const out = mixColor(KEY_WHITE_GRID, colors.keyBlack, progress);
      expect(out).toMatch(/^rgba\(\d+, \d+, \d+, \d+(\.\d+)?\)$/);
    }
  });
});
