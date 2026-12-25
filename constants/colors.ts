/**
 * chordtry colour system — moonpond palette
 *
 * the twelve-swatch field: navy, emerald, slate teal, sky, aqua, cream,
 * taupe, dark slate, mustard, olive, red, salmon.
 * deep blue night field, frosted surfaces, thin aqua edges, cream type.
 */

export const palette = {
  navy: "#0e3b6e",
  green: "#0c7c66",
  slateTeal: "#527d7e",
  sky: "#6fb4ce",
  aqua: "#9ec3c7",
  cream: "#f2efe9",
  taupe: "#7a7065",
  darkSlate: "#384344",
  mustard: "#c6ba38",
  olive: "#7b6926",
  red: "#d1382c",
  salmon: "#f2a488",
} as const;

export const colors = {
  background: palette.navy,
  backgroundDeep: palette.darkSlate,
  shell: "rgba(242,239,233,0.07)",
  shellAlt: "rgba(242,239,233,0.045)",
  border: "rgba(158,195,199,0.22)",
  borderStrong: "rgba(158,195,199,0.46)",

  text: palette.cream,
  textSoft: "rgba(242,239,233,0.76)",
  textFaint: "rgba(158,195,199,0.64)",

  /* accents */
  cyan: palette.sky,
  cyanSoft: "rgba(111,180,206,0.18)",
  cyanEdge: "rgba(111,180,206,0.58)",
  teal: palette.green,
  blue: palette.slateTeal,
  blueSoft: "rgba(82,125,126,0.22)",
  mint: palette.aqua,
  silver: palette.aqua,

  /* the new swatches, named for what they are */
  navy: palette.navy,
  green: palette.green,
  sky: palette.sky,
  aqua: palette.aqua,
  cream: palette.cream,
  taupe: palette.taupe,
  slate: palette.darkSlate,
  mustard: palette.mustard,
  olive: palette.olive,
  red: palette.red,
  salmon: palette.salmon,

  /* the staff itself — bar lines are strong, beats quiet */
  measureLine: "rgba(242,239,233,0.86)",
  beatLine: "rgba(158,195,199,0.38)",
  /** a row a shade lighter than its neighbour: the line the eye reads */
  rowTint: "rgba(158,195,199,0.07)",

  noteEdgeStrong: "#5aaaff",
  /** stark blue faces for normal & selected user note blocks */
  noteFaceTop: "rgba(38,124,250,0.88)",
  noteFaceBottom: "rgba(13,67,176,0.90)",
  noteFaceTopOn: "rgba(78,162,255,0.96)",
  noteFaceBottomOn: "rgba(22,92,217,0.94)",
  noteHalo: "rgba(38,124,250,0.18)",
  noteHaloEdge: "rgba(90,170,255,0.44)",
  noteHaloOn: "rgba(78,162,255,0.32)",
  noteHaloEdgeOn: "rgba(166,214,255,0.88)",

  /** warm bright orange-yellow faces for harmonic chord-tree variation blocks */
  variationTop: "rgba(255,178,36,0.95)",
  variationBottom: "rgba(232,116,0,0.92)",
  variationEdge: "#ffc44d",
  variationHalo: "rgba(255,162,20,0.28)",
  variationHaloEdge: "rgba(255,198,77,0.82)",

  cursor: "rgba(242,239,233,0.34)",
  timelineCore: "#faf6ee",
  timelineGlow: "rgba(247,243,232,0.30)",
  /** the scratch bar's view window: a pastel warm-butter neon filament marker */
  frame: "#fef0b8",
  frameSoft: "rgba(254,240,184,0.22)",
  frameEdge: "rgba(254,240,184,0.88)",
  /** the major measure divider: cyan light glowing like a neon tube */
  barCore: "#b8f5ff",
  barGlowNear: "rgba(72,229,255,0.38)",
  barGlowFar: "rgba(34,211,238,0.15)",
  keyWhite: "rgba(242,239,233,0.12)",
  keyWhitePressed: "rgba(111,180,206,0.36)",
  keyBlack: "#384344",
  keyBlackPressed: "#527d7e",
  keyEdge: "rgba(158,195,199,0.28)",
} as const;

/** Staff tint of a key — the morph starts here and lands on the piano colour. */
export const KEY_WHITE_GRID = "rgba(242,239,233,0.012)";
export const KEY_BLACK_GRID = "rgba(158,195,199,0.04)";

/** Panel and control radii, with crisp 3px Logic DAW MIDI note corners. */
export const RADIUS = { panel: 24, control: 12, note: 3 } as const;

interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

function parseColor(input: string): RGBA {
  const value = input.trim();
  if (value.startsWith("#")) {
    const full =
      value.length === 4
        ? value
            .slice(1)
            .split("")
            .map((c) => c + c)
            .join("")
        : value.slice(1);
    const hex = full.length === 6 ? `${full}ff` : full;
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
      a: parseInt(hex.slice(6, 8), 16) / 255,
    };
  }
  const match = /rgba?\(([^)]+)\)/.exec(value);
  if (match) {
    const parts = match[1].split(",").map((p) => Number(p.trim()));
    return {
      r: parts[0] || 0,
      g: parts[1] || 0,
      b: parts[2] || 0,
      a: parts.length > 3 && Number.isFinite(parts[3]) ? parts[3] : 1,
    };
  }
  return { r: 0, g: 0, b: 0, a: 1 };
}

/**
 * Mix two colour strings. The staff-to-piano morph is driven by a plain
 * number, so key fills interpolate here instead of through Animated.
 */
export function mixColor(from: string, to: string, progress: number): string {
  const t = Number.isFinite(progress)
    ? Math.min(1, Math.max(0, progress))
    : 0;
  // exact endpoints come back as written, so the piano lands on its real fill
  if (t <= 0) return from;
  if (t >= 1) return to;

  const a = parseColor(from);
  const b = parseColor(to);
  const lerp = (x: number, y: number): number => Math.round(x + (y - x) * t);
  const alpha = a.a + (b.a - a.a) * t;
  return `rgba(${lerp(a.r, b.r)}, ${lerp(a.g, b.g)}, ${lerp(a.b, b.b)}, ${Number(
    alpha.toFixed(3),
  )})`;
}
