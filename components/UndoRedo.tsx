import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ANALOG } from "./AnalogHardware";
import { font, weight } from "@/constants/typography";

interface UndoRedoProps {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

/** Undo / redo: bare glyphs in the header beside the wordmark — no bento box around them. */
export function UndoRedo({ canUndo, canRedo, onUndo, onRedo }: UndoRedoProps) {
  return (
    <View testID="undo-redo-row" style={styles.row}>
      <Pressable
        testID="undo-button"
        accessibilityRole="button"
        accessibilityLabel="undo"
        disabled={!canUndo}
        onPress={onUndo}
        style={({ pressed }) => [
          styles.button,
          !canUndo && styles.off,
          pressed && canUndo && styles.pressed,
        ]}
      >
        <Text style={[styles.glyph, canUndo && styles.glyphLive]}>↺</Text>
      </Pressable>
      <Pressable
        testID="redo-button"
        accessibilityRole="button"
        accessibilityLabel="redo"
        disabled={!canRedo}
        onPress={onRedo}
        style={({ pressed }) => [
          styles.button,
          !canRedo && styles.off,
          pressed && canRedo && styles.pressed,
        ]}
      >
        <Text style={[styles.glyph, canRedo && styles.glyphLive]}>↻</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    gap: 5,
  },
  button: {
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  off: {
    opacity: 0.36,
  },
  glyph: {
    color: ANALOG.inkSoft,
    fontSize: 19,
    lineHeight: 22,
    fontFamily: font.medium,
    fontWeight: weight.medium,
  },
  glyphLive: {
    color: ANALOG.bone,
    textShadowColor: ANALOG.neonIceGlow,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  pressed: {
    opacity: 0.68,
  },
});
