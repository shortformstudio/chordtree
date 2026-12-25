import React from "react";
import { Platform, StyleSheet, View, type ViewStyle } from "react-native";

import { colors } from "@/constants/colors";
import { useElementSize } from "@/hooks/useElementSize";

interface PlayheadProps {
  cursor: number | null;
  /** 0 = grid, 1 = piano — the line holds its place and dims a little */
  morph: number;
  /** first step at the left edge */
  viewStart: number;
  /** steps drawn across the frame */
  visible: number;
  /** true while transcribing audio onto the grid */
  recording?: boolean;
}

/**
 * The timeline beam.
 * Creamy white and slightly glowing so it reads like a warm cathode filament
 * gliding smoothly across the whole looped sequence.
 */
export function Playhead({
  cursor,
  morph,
  viewStart,
  visible,
  recording = false,
}: PlayheadProps) {
  const { ref, size, onLayout } = useElementSize();

  const safeVisible = Math.max(1, visible);
  const stepW = size.width > 0 ? size.width / safeVisible : 0;
  if (cursor === null || stepW <= 0) {
    return <View ref={ref} style={styles.layer} onLayout={onLayout} pointerEvents="none" />;
  }

  const column = cursor - viewStart;
  const inside = column >= 0 && column <= safeVisible;
  const left = Math.min(
    Math.max(0, Math.min(column, safeVisible) * stepW),
    Math.max(0, size.width - 2),
  );
  const opacity = (1 - Math.min(1, morph) * 0.38) * (inside ? 1 : 0.4);

  const webBeamGlow: ViewStyle | undefined =
    Platform.OS === "web"
      ? ({
          boxShadow:
            "0 0 7px rgba(250,246,238,0.72), 0 0 16px rgba(242,239,233,0.30)",
        } as unknown as ViewStyle)
      : undefined;

  return (
    <View
      ref={ref}
      testID="playhead-layer"
      style={styles.layer}
      onLayout={onLayout}
      pointerEvents="none"
    >
      <View
        style={[
          styles.glowOuter,
          { left: left - 7, opacity: opacity * 0.32 },
        ]}
      />
      <View
        style={[
          styles.glowInner,
          { left: left - 3, opacity: opacity * 0.55 },
        ]}
      />
      <View
        testID={recording ? "recording-timeline" : "playback-timeline"}
        style={[styles.core, { left, opacity }, webBeamGlow]}
      />
      <View
        style={[
          styles.cap,
          { left: left - 2, opacity },
          webBeamGlow,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  glowOuter: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 16,
    backgroundColor: "rgba(247,243,232,0.16)",
  },
  glowInner: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 8,
    backgroundColor: colors.timelineGlow,
  },
  core: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: colors.timelineCore,
    shadowColor: colors.timelineCore,
    shadowOpacity: 0.75,
    shadowRadius: 7,
    shadowOffset: { width: 0, height: 0 },
  },
  cap: {
    position: "absolute",
    top: 0,
    width: 6,
    height: 4,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    backgroundColor: colors.timelineCore,
  },
});
