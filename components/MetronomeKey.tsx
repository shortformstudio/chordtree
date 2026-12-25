import React from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { ANALOG, analogKeyWebShadow, NeonTube } from "./AnalogHardware";
import { font, weight } from "@/constants/typography";

interface MetronomeKeyProps {
  on: boolean;
  onPress: () => void;
}

function MetronomeGlyph({ on }: { on: boolean }) {
  const stroke = on ? ANALOG.neonIce : "rgba(196,245,255,0.5)";
  const glow = on ? ANALOG.neonIceGlow : "rgba(158,195,199,0.24)";
  if (Platform.OS === "web") {
    return React.createElement(
      "svg",
      {
        viewBox: "0 0 24 24",
        width: 17,
        height: 17,
        "aria-hidden": "true",
        style: { filter: `drop-shadow(0 0 ${on ? 7 : 2}px ${glow})` },
      },
      React.createElement("path", {
        d: "M9.4 3.4h5.2L19 20.6H5z",
        fill: "none",
        stroke,
        strokeWidth: "1.5",
        strokeLinejoin: "round",
      }),
      React.createElement("line", {
        x1: "12",
        y1: "6.4",
        x2: on ? "15.6" : "14.4",
        y2: on ? "16.4" : "15.6",
        stroke,
        strokeWidth: "1.5",
        strokeLinecap: "round",
      }),
      React.createElement("circle", {
        cx: on ? "15.6" : "14.4",
        cy: on ? "16.4" : "15.6",
        r: "1.5",
        fill: stroke,
      }),
      on
        ? null
        : React.createElement("line", {
            x1: "4",
            y1: "20",
            x2: "20",
            y2: "4",
            stroke: "rgba(158,195,199,0.72)",
            strokeWidth: "1.8",
            strokeLinecap: "round",
          }),
    );
  }
  return (
    <View style={styles.nativeGlyphWrap}>
      <Text style={[styles.nativeGlyph, { color: stroke }]}>△</Text>
      {!on ? <View style={styles.nativeStrike} /> : null}
    </View>
  );
}

/**
 * Metronome toggle beside the tempo box: lit blue while the click runs on
 * every beat (downbeats accented), struck through when off.
 */
export function MetronomeKey({ on, onPress }: MetronomeKeyProps) {
  return (
    <Pressable
      testID="metronome-key"
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={on ? "metronome on" : "metronome off"}
      onPress={onPress}
      style={({ pressed }) => [
        styles.key,
        analogKeyWebShadow,
        on && styles.keyOn,
        pressed && styles.pressed,
      ]}
    >
      <NeonTube
        color={ANALOG.neonIce}
        glow={ANALOG.neonIceGlow}
        width={12}
        height={2}
        active={on}
        style={styles.filament}
      />
      <MetronomeGlyph on={on} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  key: {
    width: 38,
    height: 40,
    flexShrink: 0,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.keyMid,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    opacity: 0.86,
  },
  keyOn: {
    borderColor: "rgba(184,245,255,0.66)",
    opacity: 1,
  },
  filament: {
    position: "absolute",
    top: 4,
  },
  pressed: {
    opacity: 0.72,
  },
  nativeGlyphWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  nativeGlyph: {
    fontSize: 15,
    lineHeight: 17,
    fontFamily: font.medium,
    fontWeight: weight.medium,
  },
  nativeStrike: {
    position: "absolute",
    width: 20,
    height: 1.6,
    borderRadius: 1,
    backgroundColor: "rgba(158,195,199,0.72)",
    transform: [{ rotate: "-45deg" }],
  },
});
