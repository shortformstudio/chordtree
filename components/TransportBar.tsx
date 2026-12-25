import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { font, tracking } from "@/constants/typography";

interface TransportBarProps {
  running: boolean;
  recording: boolean;
  onToggleLoop: () => void;
  onToggleRecording: () => void;
}

/**
 * The wide control at the bottom right: loop on the left, record beside it.
 * Recording only arms while the loop turns — stopping the recorder leaves the
 * loop playing, it simply stops collecting new notes.
 */
export function TransportBar({
  running,
  recording,
  onToggleLoop,
  onToggleRecording,
}: TransportBarProps) {
  return (
    <View style={styles.bar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={running ? "stop the loop" : "start the loop"}
        onPress={onToggleLoop}
        style={({ pressed }) => [styles.loop, running && styles.loopOn, pressed && styles.pressed]}
      >
        <Text style={[styles.glyph, running && styles.glyphOn]}>↻</Text>
        <Text style={[styles.label, running && styles.labelOn]}>
          {running ? "looping" : "loop"}
        </Text>
      </Pressable>

      {/* the record slot is always laid out so the bar never widens on play */}
      <View style={styles.divider} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={recording ? "stop recording" : "record into the loop"}
        onPress={onToggleRecording}
        disabled={!running}
        style={({ pressed }) => [
          styles.record,
          recording && styles.recordOn,
          !running && styles.recordIdle,
          pressed && styles.pressed,
        ]}
      >
        <View style={[styles.dot, recording ? styles.dotOn : styles.dotIdle, !running && styles.dotIdle]} />
        <Text style={[styles.label, recording && styles.labelOn, !running && styles.labelIdle]}>
          {recording ? "recording" : "record"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    alignSelf: "flex-end",
    flexDirection: "row",
    alignItems: "center",
    minWidth: 300,
    padding: 6,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.shell,
    gap: 4,
  },
  loop: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.shellAlt,
  },
  loopOn: {
    borderColor: colors.cyan,
    backgroundColor: colors.cyanSoft,
  },
  record: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.shellAlt,
  },
  recordOn: {
    borderColor: "#fb7185",
    backgroundColor: "rgba(251,113,133,0.14)",
  },
  recordIdle: {
    opacity: 0.42,
    borderStyle: "dashed",
  },
  labelIdle: {
    color: colors.textFaint,
  },
  divider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
    backgroundColor: colors.border,
  },
  glyph: {
    color: colors.textSoft,
    fontSize: 20,
    lineHeight: 22,
  },
  glyphOn: {
    color: colors.cyan,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: "rgba(251,113,133,0.55)",
  },
  dotIdle: {
    backgroundColor: "rgba(251,113,133,0.55)",
  },
  dotOn: {
    backgroundColor: "#fb7185",
    shadowColor: "#fb7185",
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 3,
  },
  label: {
    color: colors.textSoft,
    fontSize: 11,
    letterSpacing: tracking.wide,
    fontFamily: font.light,
    textTransform: "lowercase",
  },
  labelOn: {
    color: colors.text,
    fontFamily: font.medium,
  },
  pressed: {
    opacity: 0.62,
  },
});
