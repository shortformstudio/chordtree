import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { ANALOG, analogWellWebShadow, NeonTube } from "./AnalogHardware";
import { font, weight } from "@/constants/typography";
import { LOOP_BEATS, type LoopBeats } from "@/lib/music/sequencer";

interface LoopLengthSelectorProps {
  beats: LoopBeats;
  onChange: (beats: LoopBeats) => void;
}

/**
 * Compositional grid length: 4, 8, 16 or 32 beats. The pick resizes the whole
 * notation grid and the loop that plays it — fewer beats, less room; more
 * beats, a longer cycle.
 */
export function LoopLengthSelector({ beats, onChange }: LoopLengthSelectorProps) {
  return (
    <View testID="loop-length-selector" style={[styles.well, analogWellWebShadow]}>
      <NeonTube
        color={ANALOG.neonIce}
        glow={ANALOG.neonIceGlow}
        width={16}
        height={2}
        active
        style={styles.filament}
      />
      <View style={styles.chipRow}>
        {LOOP_BEATS.map((candidate) => {
          const active = candidate === beats;
          return (
            <Pressable
              key={`len-${candidate}`}
              testID={`loop-beats-${candidate}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`loop length ${candidate} beats`}
              onPress={() => onChange(candidate)}
              style={({ pressed }) => [
                styles.chip,
                active && styles.chipOn,
                pressed && styles.pressed,
              ]}
            >
              <Text numberOfLines={1} style={[styles.chipText, active && styles.chipTextOn]}>
                {candidate}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  well: {
    height: 40,
    flexShrink: 0,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.metal2,
    paddingHorizontal: 4,
    paddingTop: 4,
    paddingBottom: 3,
    justifyContent: "center",
    overflow: "hidden",
  },
  filament: {
    position: "absolute",
    top: 2,
  },
  chipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  chip: {
    width: 20,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
    alignItems: "center",
    justifyContent: "center",
  },
  chipOn: {
    borderColor: "rgba(184,245,255,0.72)",
    backgroundColor: "rgba(111,180,206,0.2)",
  },
  chipText: {
    color: "rgba(196,245,255,0.62)",
    fontSize: 10,
    fontFamily: font.mono,
    fontWeight: weight.medium,
    letterSpacing: 0.4,
    fontVariant: ["tabular-nums"],
  },
  chipTextOn: {
    color: "#eafcff",
    textShadowColor: ANALOG.neonIceGlow,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 7,
  },
  pressed: {
    opacity: 0.7,
  },
});
