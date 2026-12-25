import { LinearGradient } from "expo-linear-gradient";
import React, { useRef } from "react";
import { Platform, StyleSheet, Text, type TextStyle, View, type GestureResponderEvent } from "react-native";

import { colors } from "@/constants/colors";
import { font, weight } from "@/constants/typography";
import { useElementSize } from "@/hooks/useElementSize";
import { isBlackKey, pitchClassName, windowNotes } from "@/lib/music/pitch";
import { naturalLetters, rowBands } from "@/lib/music/staff";

/** Logic-style piano-roll key gutter width. */
export const PITCH_GUTTER = 52;
/** Height of the Logic-style bar/beat ruler header above the MIDI lanes. */
export const RULER_HEIGHT = 18;

interface PitchLabelsProps {
  windowStart: number;
  /** 0 = grid, 1 = piano */
  morph: number;
  /** MIDI pitches that currently have at least one note on their row */
  occupiedPitches?: ReadonlySet<number>;
  /** pitch rows the gutter draws — matches the grid exactly */
  rows?: number;
  /** roll the view up or down the keyboard by whole semitones */
  onScroll: (delta: number) => void;
}

function rowPitch(height: number, rowCount: number): number {
  return rowCount > 0 && height > 0 ? height / rowCount : 1;
}

/**
 * Logic Pro DAW-style MIDI Piano Roll key gutter:
 * - Flush with the MIDI grid inside one unified Piano Roll frame.
 * - Includes an 18px top corner header matching StaffGrid's bar/beat ruler so every
 *   key row aligns pixel-for-pixel with its horizontal lane across the grid.
 * - All CAPITAL note letters (C, D, E, F, G, A, B) sit on one razor-straight vertical
 *   alignment axis, smoothly fading to warm slightly-orange when their row has notes.
 */
export function PitchLabels({
  windowStart,
  morph,
  occupiedPitches,
  rows = 13,
  onScroll,
}: PitchLabelsProps) {
  const { ref, size, onLayout } = useElementSize();

  const notes = windowNotes(windowStart, rows);
  const letters = naturalLetters(windowStart, rows);
  const letterByMidi = new Map<number, string>();
  let letterIndex = 0;
  for (const midi of notes) {
    if (isBlackKey(midi)) continue;
    letterByMidi.set(midi, (letters[letterIndex] ?? "").toUpperCase());
    letterIndex += 1;
  }

  const bands = size.height > 0 ? rowBands(notes.length, size.height) : [];
  const rowCount = notes.length;

  const origin = useRef<{ y: number; start: number } | null>(null);
  const current = useRef(windowStart);
  current.current = windowStart;
  const scrollRef = useRef(onScroll);
  scrollRef.current = onScroll;
  const metrics = useRef({ height: 0, rows: 0 });
  metrics.current = { height: size.height, rows: rowCount };

  const beginRoll = (pointerY: number): void => {
    origin.current = { y: pointerY, start: current.current };
  };

  const roll = (pointerY: number): void => {
    const start = origin.current;
    if (!start) return;
    const step = rowPitch(metrics.current.height, metrics.current.rows);
    const target = start.start + Math.round((start.y - pointerY) / step);
    const diff = target - current.current;
    if (diff !== 0) scrollRef.current(diff);
  };

  const endRoll = (): void => {
    origin.current = null;
  };

  const localY = (event: GestureResponderEvent): number | null => {
    const native = event.nativeEvent as unknown as {
      locationY?: number;
      clientY?: number;
      pageY?: number;
      changedTouches?: Array<{ pageY?: number }>;
    };
    if (typeof native.locationY === "number") return native.locationY;

    const node = ref.current as unknown as {
      getBoundingClientRect?: () => { top: number };
    } | null;
    const box = node?.getBoundingClientRect?.();
    if (!box) return null;
    if (typeof native.clientY === "number") return native.clientY - box.top;
    const touch =
      native.changedTouches && native.changedTouches.length > 0
        ? native.changedTouches[0]
        : null;
    const pageY = touch?.pageY ?? native.pageY;
    if (typeof pageY !== "number") return null;
    const scrollY = typeof window !== "undefined" ? window.scrollY : 0;
    return pageY - scrollY - box.top;
  };

  const onResponderGrant = (event: GestureResponderEvent): void => {
    const y = localY(event);
    if (y !== null) beginRoll(y);
  };

  const onResponderMove = (event: GestureResponderEvent): void => {
    if (!origin.current) return;
    const y = localY(event);
    if (y !== null) roll(y);
  };

  const onResponderRelease = (): void => endRoll();

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const node = ref.current as unknown as {
      addEventListener?: (type: string, handler: (event: PointerEvent) => void) => void;
      removeEventListener?: (type: string, handler: (event: PointerEvent) => void) => void;
      getBoundingClientRect?: () => { top: number };
    } | null;
    if (!node?.addEventListener || !node.getBoundingClientRect) return;

    const boxTop = (): number => node.getBoundingClientRect?.().top ?? 0;
    const down = (event: PointerEvent): void => {
      beginRoll(event.clientY - boxTop());
      event.preventDefault();
    };
    const move = (event: PointerEvent): void => {
      if (!origin.current) return;
      event.preventDefault();
      roll(event.clientY - boxTop());
    };
    const up = (): void => endRoll();

    node.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      node.removeEventListener?.("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const webLetterTransition: TextStyle | undefined =
    Platform.OS === "web"
      ? ({
          transition: "color 240ms ease, text-shadow 240ms ease, opacity 240ms ease",
        } as unknown as TextStyle)
      : undefined;

  const drums = bands.map((band, index) => {
    const midi = notes[notes.length - 1 - index];
    const black = isBlackKey(midi);
    const isOctaveC = midi % 12 === 0;
    const octaveNum = Math.floor(midi / 12) - 1;
    const hasNotes = occupiedPitches?.has(midi) ?? false;
    return {
      key: midi,
      top: band.top,
      height: band.height,
      letter: black ? pitchClassName(midi).toUpperCase() : letterByMidi.get(midi) ?? "",
      isOctaveC,
      octaveNum,
      black,
      hasNotes,
    };
  });

  return (
    <View style={styles.outer}>
      {/* Ruler corner cap aligning flush with StaffGrid's 18px top ruler */}
      <View style={styles.rulerCorner} />

      <View
        ref={ref}
        testID="pitch-column"
        accessibilityLabel="pitch column — drag vertically to shift octave range"
        onLayout={onLayout}
        onStartShouldSetResponder={() => Platform.OS !== "web"}
        onMoveShouldSetResponder={() => Platform.OS !== "web"}
        onResponderGrant={onResponderGrant}
        onResponderMove={onResponderMove}
        onResponderRelease={onResponderRelease}
        onResponderTerminate={onResponderRelease}
        style={styles.gutter}
      >
        {drums.map((drum) => (
          <View
            key={`drum-${drum.key}`}
            testID={`pitch-cell-${drum.key}`}
            pointerEvents="none"
            style={[
              styles.rowCell,
              {
                top: drum.top,
                height: drum.height,
                opacity: drum.black ? 1 - morph * 0.2 : 1,
              },
            ]}
          >
            {drum.black ? (
              <>
                <View style={styles.blackRowBed} />
                <LinearGradient
                  colors={
                    drum.hasNotes
                      ? ["#28211d", "#1c1818", "#131418"]
                      : ["#1c2229", "#13181e", "#0d1116"]
                  }
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={[
                    styles.blackKeyCap,
                    drum.hasNotes && styles.blackKeyCapActive,
                  ]}
                />
                {drum.hasNotes ? (
                  <Text
                    testID={`pitch-letter-${drum.key}`}
                    style={[styles.sharpActiveLetter, webLetterTransition]}
                  >
                    {drum.letter}
                  </Text>
                ) : null}
              </>
            ) : (
              <>
                <LinearGradient
                  colors={
                    drum.hasNotes
                      ? ["#3a3634", "#302f31", "#282b30"]
                      : ["#36404a", "#2d363f", "#262e36"]
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={StyleSheet.absoluteFill}
                />
                {drum.isOctaveC ? (
                  <Text
                    style={[
                      styles.octaveTagLeft,
                      drum.hasNotes && styles.octaveTagOrange,
                      webLetterTransition,
                    ]}
                  >
                    {drum.octaveNum}
                  </Text>
                ) : null}
                <Text
                  testID={`pitch-letter-${drum.key}`}
                  style={[
                    styles.drumLetter,
                    drum.isOctaveC && styles.drumLetterC,
                    drum.hasNotes && styles.drumLetterOrange,
                    webLetterTransition,
                  ]}
                >
                  {drum.letter}
                </Text>
              </>
            )}

            <View
              style={[
                styles.rowDivider,
                drum.isOctaveC && styles.octaveDivider,
              ]}
            />
          </View>
        ))}

        <View pointerEvents="none" style={styles.rightEdgeBezel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    width: PITCH_GUTTER,
    flexShrink: 0,
    flexGrow: 0,
    alignSelf: "stretch",
    backgroundColor: "#171d24",
  },
  rulerCorner: {
    height: RULER_HEIGHT,
    backgroundColor: "#12171e",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(154,192,208,0.22)",
    borderRightWidth: 1,
    borderRightColor: "rgba(0,0,0,0.8)",
  },
  gutter: {
    flex: 1,
    width: PITCH_GUTTER,
    overflow: "hidden",
    backgroundColor: "#181e24",
  },
  rowCell: {
    position: "absolute",
    left: 0,
    right: 0,
    overflow: "hidden",
    justifyContent: "center",
  },
  blackRowBed: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "#242c34",
  },
  blackKeyCap: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 1,
    width: "58%",
    borderTopRightRadius: 2.5,
    borderBottomRightRadius: 2.5,
    borderRightWidth: 1.5,
    borderTopWidth: 1,
    borderRightColor: "#080b0f",
    borderTopColor: "rgba(255,255,255,0.09)",
  },
  blackKeyCapActive: {
    borderRightColor: "rgba(255,164,84,0.75)",
  },
  rowDivider: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 1,
    backgroundColor: "rgba(12,16,21,0.76)",
  },
  octaveDivider: {
    backgroundColor: "rgba(184,245,255,0.28)",
  },
  octaveTagLeft: {
    position: "absolute",
    left: 5,
    color: "rgba(186,210,218,0.38)",
    fontSize: 7.5,
    lineHeight: 10,
    fontFamily: font.mono,
  },
  octaveTagOrange: {
    color: "rgba(255,176,102,0.72)",
  },
  drumLetter: {
    position: "absolute",
    right: 8,
    width: 12,
    textAlign: "center",
    color: colors.cream,
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: weight.medium,
    fontFamily: font.medium,
    textTransform: "uppercase",
  },
  drumLetterC: {
    fontWeight: "700",
  },
  drumLetterOrange: {
    color: "#ffa34d",
    textShadowColor: "rgba(255,146,52,0.65)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 7,
  },
  sharpActiveLetter: {
    position: "absolute",
    right: 5,
    color: "#ffa34d",
    fontSize: 9.5,
    lineHeight: 12,
    fontFamily: font.medium,
    fontWeight: weight.medium,
    textTransform: "uppercase",
    textShadowColor: "rgba(255,146,52,0.6)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  rightEdgeBezel: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: 1.5,
    backgroundColor: "rgba(6,9,13,0.92)",
  },
});
