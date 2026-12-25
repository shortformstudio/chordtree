import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ANALOG, analogWellWebShadow, NeonTube } from "./AnalogHardware";
import { font, weight } from "@/constants/typography";

interface TreeSoloSwitchProps {
  /** solo the blue original notes on their own */
  soloOriginal: boolean;
  /** solo the gold chordtree notes on their own */
  soloTree: boolean;
  onChangeOriginal: (solo: boolean) => void;
  onChangeTree: (solo: boolean) => void;
  /** compact form for the crowded landscape carousel */
  compact?: boolean;
}

const ORIGINAL_FACE = "rgba(78,162,255,0.94)";
const TREE_FACE = "rgba(255,178,36,0.95)";

/**
 * Chordtree audition solo — DAW style, one switch per side. Each side solos
 * itself independently; with neither soloed both the blue originals and the
 * gold tree notes play together.
 */
export function TreeSoloSwitch({
  soloOriginal,
  soloTree,
  onChangeOriginal,
  onChangeTree,
  compact = false,
}: TreeSoloSwitchProps) {
  const accent = soloOriginal ? ORIGINAL_FACE : soloTree ? TREE_FACE : ANALOG.neonIce;
  const glow = soloOriginal
    ? "rgba(78,162,255,0.7)"
    : soloTree
      ? "rgba(255,176,32,0.7)"
      : ANALOG.neonIceGlow;

  return (
    <View
      testID="tree-solo-switch"
      style={[styles.well, compact && styles.wellCompact, analogWellWebShadow]}
    >
      <NeonTube color={accent} glow={glow} width={14} height={2} active style={styles.filament} />
      <Pressable
        testID="solo-original-button"
        accessibilityRole="button"
        accessibilityLabel={soloOriginal ? "solo original off" : "solo original on"}
        onPress={() => onChangeOriginal(!soloOriginal)}
        style={({ pressed }) => [
          styles.chip,
          soloOriginal && styles.chipOriginalOn,
          pressed && styles.pressed,
        ]}
      >
        <View style={[styles.swatch, { backgroundColor: ORIGINAL_FACE }]} />
        <Text numberOfLines={1} style={[styles.chipText, soloOriginal && styles.chipTextOn]}>
          original
        </Text>
      </Pressable>
      <Pressable
        testID="solo-tree-button"
        accessibilityRole="button"
        accessibilityLabel={soloTree ? "solo tree off" : "solo tree on"}
        onPress={() => onChangeTree(!soloTree)}
        style={({ pressed }) => [
          styles.chip,
          soloTree && styles.chipTreeOn,
          pressed && styles.pressed,
        ]}
      >
        <View style={[styles.swatch, { backgroundColor: TREE_FACE }]} />
        <Text numberOfLines={1} style={[styles.chipText, soloTree && styles.chipTextOn]}>
          tree
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  well: {
    height: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.metal2,
    paddingHorizontal: 4,
    paddingTop: 4,
    paddingBottom: 3,
    overflow: "hidden",
    flexShrink: 0,
  },
  wellCompact: {
    height: 30,
    paddingHorizontal: 3,
    gap: 2,
  },
  filament: {
    position: "absolute",
    top: 2,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 24,
    paddingHorizontal: 7,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
  },
  chipOriginalOn: {
    borderColor: "rgba(120,180,255,0.85)",
    backgroundColor: "rgba(38,124,250,0.26)",
  },
  chipTreeOn: {
    borderColor: "rgba(255,196,77,0.85)",
    backgroundColor: "rgba(255,162,20,0.24)",
  },
  swatch: {
    width: 7,
    height: 7,
    borderRadius: 2,
  },
  chipText: {
    color: "rgba(196,245,255,0.62)",
    fontSize: 10,
    fontFamily: font.mono,
    fontWeight: weight.medium,
    letterSpacing: 0.8,
    textTransform: "lowercase",
  },
  chipTextOn: {
    color: "#f5f3ed",
    textShadowColor: "rgba(242,239,233,0.5)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  pressed: {
    opacity: 0.7,
  },
});
