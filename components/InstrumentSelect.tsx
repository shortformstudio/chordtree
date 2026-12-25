import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
  ANALOG,
  analogShellWebShadow,
  analogWellWebShadow,
  MetalFaceplate,
  NeonTube,
} from "./AnalogHardware";
import { font, weight } from "@/constants/typography";
import { INSTRUMENTS, type Instrument } from "@/lib/audio/synth";

interface InstrumentSelectProps {
  instrument: Instrument;
  onChange: (instrument: Instrument) => void;
}

/**
 * Voice carousel: `‹  rhodes  ›` — one tap walks the instrument list in
 * either direction instead of opening a dropdown.
 */
export function InstrumentSelect({ instrument, onChange }: InstrumentSelectProps) {
  const index = Math.max(
    0,
    INSTRUMENTS.findIndex((voice) => voice.id === instrument),
  );
  const current = INSTRUMENTS[index] ?? INSTRUMENTS[0];

  const step = (delta: -1 | 1): void => {
    const next = (index + delta + INSTRUMENTS.length) % INSTRUMENTS.length;
    const voice = INSTRUMENTS[next];
    if (voice) onChange(voice.id);
  };

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`previous instrument from ${current.label}`}
        onPress={() => step(-1)}
        style={({ pressed }) => [styles.arrow, analogShellWebShadow, pressed && styles.pressed]}
      >
        <Text style={styles.arrowGlyph}>‹</Text>
      </Pressable>

      <View style={[styles.readout, analogWellWebShadow]}>
        <MetalFaceplate washOpacity={0.14} />
        <NeonTube
          color={ANALOG.neonLilac}
          glow={ANALOG.neonLilacGlow}
          width={5}
          height={5}
          style={styles.pip}
        />
        <Text numberOfLines={1} accessibilityLabel={`instrument — ${current.label}`} style={styles.value}>
          {current.label}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`next instrument from ${current.label}`}
        onPress={() => step(1)}
        style={({ pressed }) => [styles.arrow, analogShellWebShadow, pressed && styles.pressed]}
      >
        <Text style={styles.arrowGlyph}>›</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  arrow: {
    width: 26,
    height: 40,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: ANALOG.rimStrong,
    backgroundColor: ANALOG.keyMid,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  arrowGlyph: {
    color: ANALOG.bone,
    fontSize: 18,
    lineHeight: 20,
    fontFamily: font.thin,
    fontWeight: weight.thin,
  },
  readout: {
    height: 40,
    minWidth: 96,
    paddingHorizontal: 10,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
    overflow: "hidden",
  },
  pip: {
    position: "absolute",
    top: 4,
    left: 8,
  },
  value: {
    color: "#f2efe9",
    fontSize: 12,
    letterSpacing: 1.1,
    fontFamily: font.thin,
    fontWeight: weight.thin,
    textTransform: "lowercase",
    marginTop: 2,
  },
  pressed: {
    opacity: 0.7,
  },
});
