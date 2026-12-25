import React from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import {
  ANALOG,
  analogKeyWebShadow,
  NeonTube,
} from "./AnalogHardware";
import { font } from "@/constants/typography";
import type { Resolution } from "@/lib/music/sequencer";

interface TimeArrowButtonProps {
  resolution: Resolution;
  onCycle: () => void;
  width: number;
}

const DENOM: Record<Resolution, string> = {
  1: "16",
  2: "32",
  4: "64",
};

function TimescaleMagnifierGlyph() {
  if (Platform.OS === "web") {
    return React.createElement(
      "svg",
      {
        viewBox: "0 0 24 16",
        width: 22,
        height: 14,
        "aria-hidden": "true",
        style: { filter: `drop-shadow(0 0 4px ${ANALOG.neonIceGlow})` },
      },
      // Magnifying glass lens
      React.createElement("circle", {
        cx: "6.5",
        cy: "6.5",
        r: "4.2",
        fill: "rgba(184,245,255,0.12)",
        stroke: ANALOG.neonIce,
        strokeWidth: "1.6",
      }),
      // Handle
      React.createElement("line", {
        x1: "9.6",
        y1: "9.6",
        x2: "12.6",
        y2: "12.6",
        stroke: ANALOG.neonIce,
        strokeWidth: "1.6",
        strokeLinecap: "round",
      }),
      // Right-pointing arrow
      React.createElement("path", {
        d: "M13.5 7.5h8.2M18.6 4.4 22 7.5l-3.4 3.1",
        fill: "none",
        stroke: "#e8f8fc",
        strokeWidth: "1.65",
        strokeLinecap: "round",
        strokeLinejoin: "round",
      }),
    );
  }
  return <Text style={{ color: ANALOG.neonIce, fontSize: 10 }}>⌕→</Text>;
}

/**
 * Top-left corner timescale magnifying-glass + right-arrow button on the note grid:
 * Each tap cycles instantaneously through 16th -> 32nd -> 64th -> 16th.
 */
export function TimeArrowButton({ resolution, onCycle, width }: TimeArrowButtonProps) {
  const denom = DENOM[resolution];
  return (
    <Pressable
      testID="time-arrow-button"
      accessibilityRole="button"
      accessibilityLabel={`grid division 1/${denom} — tap to cycle 16th, 32nd, 64th`}
      onPress={onCycle}
      style={({ pressed }) => [
        styles.button,
        { width },
        analogKeyWebShadow,
        pressed && styles.pressed,
      ]}
    >
      <NeonTube
        color={ANALOG.neonIce}
        glow={ANALOG.neonIceGlow}
        width={14}
        height={1.6}
        style={styles.filament}
      />
      <View style={styles.innerRow}>
        <TimescaleMagnifierGlyph />
        <Text testID="time-arrow-value" style={styles.denom}>
          {denom}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 26,
    marginBottom: 6,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: "rgba(196,245,255,0.34)",
    backgroundColor: ANALOG.keyMid,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  filament: {
    position: "absolute",
    top: 2,
  },
  innerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2.5,
    marginTop: 1,
  },
  denom: {
    color: ANALOG.neonIce,
    fontFamily: font.mono,
    fontSize: 8.5,
    lineHeight: 11,
    letterSpacing: 0.3,
    fontVariant: ["tabular-nums"],
    textShadowColor: ANALOG.neonIceGlow,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 5,
  },
  pressed: {
    opacity: 0.72,
  },
});
