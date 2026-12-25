import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, RADIUS } from "@/constants/colors";
import { font } from "@/constants/typography";
import { RESOLUTIONS, ZOOMS, type Resolution, type Zoom } from "@/lib/music/sequencer";

const ZOOM_LABELS: Record<Zoom, string> = { 1: "1×", 2: "2×", 4: "4×", 8: "8×" };
const RESOLUTION_LABELS: Record<Resolution, string> = { 1: "16th", 2: "32nd", 4: "64th" };

interface GridControlsProps {
  zoom: Zoom;
  resolution: Resolution;
  viewStart: number;
  visible: number;
  steps: number;
  onZoom: (zoom: Zoom) => void;
  onResolution: (resolution: Resolution) => void;
  onPan: (direction: -1 | 1) => void;
}

/**
 * One quiet row under the view control: how far in you are, where you are in
 * the loop, and how finely the beat is cut. Every group holds the same width
 * whatever you choose, so the frame below never stirs.
 */
export function GridControls({
  zoom,
  resolution,
  viewStart,
  visible,
  steps,
  onZoom,
  onResolution,
  onPan,
}: GridControlsProps) {
  const first = viewStart + 1;
  const last = Math.min(steps, viewStart + visible);
  const atStart = viewStart <= 0;
  const atEnd = viewStart + visible >= steps;

  return (
    <View style={styles.row}>
      <View style={styles.group}>
        {ZOOMS.map((value) => (
          <Pressable
            key={`zoom-${value}`}
            accessibilityLabel={`zoom ${ZOOM_LABELS[value]}`}
            accessibilityRole="button"
            onPress={() => onZoom(value)}
            style={({ pressed }) => [
              styles.pill,
              value === zoom && styles.pillActive,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.pillText, value === zoom && styles.pillTextActive]}>
              {ZOOM_LABELS[value]}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.window}>
        <Pressable
          accessibilityLabel="earlier in the loop"
          onPress={() => onPan(-1)}
          disabled={atStart}
          style={({ pressed }) => [styles.pan, atStart && styles.off, pressed && styles.pressed]}
        >
          <Text style={styles.panGlyph}>‹</Text>
        </Pressable>
        <Text style={styles.windowText}>
          {first}–{last}
          <Text style={styles.windowTotal}> / {steps}</Text>
        </Text>
        <Pressable
          accessibilityLabel="later in the loop"
          onPress={() => onPan(1)}
          disabled={atEnd}
          style={({ pressed }) => [styles.pan, atEnd && styles.off, pressed && styles.pressed]}
        >
          <Text style={styles.panGlyph}>›</Text>
        </Pressable>
      </View>

      <View style={styles.group}>
        {RESOLUTIONS.map((value) => (
          <Pressable
            key={`res-${value}`}
            accessibilityLabel={`divide beats into ${RESOLUTION_LABELS[value]}`}
            accessibilityRole="button"
            onPress={() => onResolution(value)}
            style={({ pressed }) => [
              styles.pill,
              value === resolution && styles.pillActive,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.pillText, value === resolution && styles.pillTextActive]}>
              {RESOLUTION_LABELS[value]}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: 32,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  group: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  pill: {
    minWidth: 30,
    paddingHorizontal: 6,
    paddingVertical: 5,
    borderRadius: RADIUS.control - 4,
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "transparent",
  },
  pillActive: {
    borderColor: colors.borderStrong,
    backgroundColor: colors.cyanSoft,
  },
  pillText: {
    color: colors.textFaint,
    fontSize: 9.5,
    letterSpacing: 1.4,
    fontFamily: font.mono,
    textTransform: "lowercase",
  },
  pillTextActive: {
    color: colors.cyan,
  },
  window: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  pan: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  panGlyph: {
    color: colors.textSoft,
    fontSize: 15,
    lineHeight: 17,
  },
  windowText: {
    color: colors.textSoft,
    fontSize: 9.5,
    letterSpacing: 1.2,
    fontFamily: font.mono,
    minWidth: 62,
    textAlign: "center",
  },
  windowTotal: {
    color: colors.textFaint,
  },
  off: {
    opacity: 0.3,
  },
  pressed: {
    opacity: 0.6,
  },
});
