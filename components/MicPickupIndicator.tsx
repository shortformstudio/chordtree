import React from "react";
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";

import {
  ANALOG,
  analogShellWebShadow,
  analogWellWebShadow,
  MetalFaceplate,
} from "./AnalogHardware";
import type { AudioAnalysisState } from "@/hooks/useAudioAnalysis";

interface MicPickupIndicatorProps {
  state: AudioAnalysisState;
  level: number;
  active: boolean;
  onPress: () => void;
}

/** 10-segment color ramp ranked green -> lime -> warm yellow when sound is picked up. */
export const SEGMENT_RAMP: readonly { color: string; glow: string }[] = [
  { color: "#22c55e", glow: "rgba(34,197,94,0.72)" },
  { color: "#2dd46f", glow: "rgba(45,212,111,0.72)" },
  { color: "#34d399", glow: "rgba(52,211,153,0.72)" },
  { color: "#4ade80", glow: "rgba(74,222,128,0.74)" },
  { color: "#6ee778", glow: "rgba(110,231,120,0.74)" },
  { color: "#a3e635", glow: "rgba(163,230,53,0.76)" },
  { color: "#bef264", glow: "rgba(190,242,100,0.76)" },
  { color: "#eab308", glow: "rgba(234,179,8,0.78)" },
  { color: "#facc15", glow: "rgba(250,204,21,0.80)" },
  { color: "#fde047", glow: "rgba(253,224,71,0.84)" },
];

const RED_NOTHING = "#ff4757";
const RED_GLOW = "rgba(255,71,87,0.78)";

function MicGlyph({ color, glow }: { color: string; glow: string }) {
  if (Platform.OS === "web") {
    return React.createElement(
      "svg",
      {
        viewBox: "0 0 24 24",
        width: 13,
        height: 13,
        "aria-hidden": "true",
        style: { filter: `drop-shadow(0 0 5px ${glow})` },
      },
      React.createElement("rect", {
        x: "9",
        y: "3",
        width: "6",
        height: "11",
        rx: "3",
        fill: "none",
        stroke: color,
        strokeWidth: "2",
      }),
      React.createElement("path", {
        d: "M5.5 11a6.5 6.5 0 0 0 13 0",
        fill: "none",
        stroke: color,
        strokeWidth: "1.9",
        strokeLinecap: "round",
      }),
      React.createElement("line", {
        x1: "12",
        y1: "17.5",
        x2: "12",
        y2: "21",
        stroke: color,
        strokeWidth: "1.9",
        strokeLinecap: "round",
      }),
    );
  }
  return <Text style={{ color, fontSize: 11 }}>●</Text>;
}

/**
 * Top microphone pickup amplitude indicator:
 * - Ranked Green -> Yellow across 10 LED segments proportional to real-time input amplitude.
 * - Glows Red when nothing is picked up (silence, unarmed, or blocked).
 */
export function MicPickupIndicator({
  state,
  level,
  active,
  onPress,
}: MicPickupIndicatorProps) {
  const safeLevel = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
  const hasPickup = state === "active" && safeLevel > 0.03;
  const litCount = hasPickup
    ? Math.min(SEGMENT_RAMP.length, Math.max(1, Math.ceil(safeLevel * SEGMENT_RAMP.length)))
    : 0;

  const peakTone =
    litCount > 0
      ? SEGMENT_RAMP[Math.min(SEGMENT_RAMP.length - 1, litCount - 1)]
      : { color: RED_NOTHING, glow: RED_GLOW };

  return (
    <Pressable
      testID="mic-pickup-indicator"
      accessibilityRole="button"
      accessibilityLabel={
        hasPickup
          ? `microphone pickup ${Math.round(safeLevel * 100)} percent`
          : active
            ? "microphone active, no sound picked up"
            : "activate microphone pickup meter"
      }
      onPress={onPress}
      style={({ pressed }) => [
        styles.shell,
        analogShellWebShadow,
        hasPickup ? styles.shellSignal : styles.shellNothing,
        pressed && styles.pressed,
      ]}
    >
      <MetalFaceplate washOpacity={0.14} />

      <View style={[styles.well, analogWellWebShadow]}>
        <MicGlyph color={peakTone.color} glow={peakTone.glow} />

        <View testID="mic-pickup-bars" style={styles.ladder}>
          {SEGMENT_RAMP.map((seg, idx) => {
            const isLitSignal = hasPickup && idx < litCount;
            const isRedIdle = !hasPickup && idx <= 1;
            const bg = isLitSignal
              ? seg.color
              : isRedIdle
                ? RED_NOTHING
                : "rgba(144,175,180,0.16)";
            const glow = isLitSignal ? seg.glow : isRedIdle ? RED_GLOW : undefined;

            const webSegGlow: ViewStyle | undefined =
              Platform.OS === "web" && glow
                ? ({
                    boxShadow: `0 0 5px ${bg}, 0 0 10px ${glow}`,
                  } as unknown as ViewStyle)
                : undefined;

            return (
              <View
                key={`seg-${idx}`}
                testID={`mic-seg-${idx}`}
                style={[
                  styles.segment,
                  {
                    height: 6 + Math.round((idx / (SEGMENT_RAMP.length - 1)) * 6),
                    backgroundColor: bg,
                    opacity: isLitSignal || isRedIdle ? 1 : 0.48,
                  },
                  webSegGlow,
                ]}
              />
            );
          })}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shell: {
    height: 30,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.metal2,
    padding: 3,
    overflow: "hidden",
    justifyContent: "center",
  },
  shellNothing: {
    borderColor: "rgba(255,71,87,0.42)",
  },
  shellSignal: {
    borderColor: "rgba(74,222,128,0.48)",
  },
  well: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
    zIndex: 1,
  },
  ladder: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 2.5,
    height: 13,
  },
  segment: {
    width: 3.5,
    borderRadius: 1.5,
  },
  pressed: {
    opacity: 0.74,
  },
});
