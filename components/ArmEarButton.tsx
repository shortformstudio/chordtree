import React from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { ANALOG, analogKeyWebShadow, NeonTube } from "./AnalogHardware";
import type { AudioAnalysisState } from "@/hooks/useAudioAnalysis";

interface ArmEarButtonProps {
  /** armed audio→midi: transcription stays live for every playback until pressed again */
  armed: boolean;
  /** playback is running while armed — the ear is hearing right now */
  transcribing?: boolean;
  /** live mic level 0..1, drives the filament while armed */
  level: number;
  analysisState: AudioAnalysisState;
  onPress: () => void;
}

function EarIcon({ active, hearing }: { active: boolean; hearing: boolean }) {
  const stroke = hearing ? "#7ef0b0" : active ? "#8ec2ff" : "#e6f4f7";
  const glow = hearing ? "rgba(126,240,176,0.7)" : active ? "rgba(142,194,255,0.7)" : "rgba(196,245,255,0.46)";
  if (Platform.OS === "web") {
    return React.createElement(
      "svg",
      {
        viewBox: "0 0 24 24",
        width: 18.5,
        height: 18.5,
        "aria-hidden": "true",
        style: { filter: `drop-shadow(0 0 ${active ? 8 : 4}px ${glow})` },
      },
      React.createElement("path", {
        d: "M2.6 8.6a6.4 6.4 0 0 0 0 6.8",
        fill: "none",
        stroke,
        strokeWidth: "1.6",
        strokeLinecap: "round",
      }),
      React.createElement("path", {
        d: "M5.2 10.2a3.6 3.6 0 0 0 0 3.6",
        fill: "none",
        stroke,
        strokeWidth: "1.5",
        strokeLinecap: "round",
      }),
      React.createElement("path", {
        d: "M8.8 8.8a5.4 5.4 0 1 1 10.1 2.7c-.7 1.6-1.9 2.4-2.4 3.9-.5 1.5-1.2 3.3-3.1 3.3-1.7 0-2.6-1.2-2.6-2.6",
        fill: "none",
        stroke,
        strokeWidth: "1.6",
        strokeLinecap: "round",
        strokeLinejoin: "round",
      }),
    );
  }
  return <Text style={{ color: stroke, fontSize: 13 }}>♪</Text>;
}

/**
 * The ear, moved up into the tempo row: an armed audio→midi switch. While
 * armed the mic listens through every playback and writes what it hears onto
 * the grid; pressing it again disarms.
 */
export function ArmEarButton({
  armed,
  transcribing = false,
  level,
  analysisState,
  onPress,
}: ArmEarButtonProps) {
  const safeLevel = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
  const filamentWidth: number | `${number}%` = armed
    ? `${Math.round(30 + safeLevel * 60)}%`
    : 15;

  return (
    <Pressable
      testID="arm-ear-button"
      accessibilityRole="switch"
      accessibilityState={{ checked: armed }}
      accessibilityLabel={
        transcribing ? "ear is transcribing" : armed ? "disarm audio to midi" : "arm audio to midi"
      }
      onPress={onPress}
      style={({ pressed }) => [
        styles.key,
        analogKeyWebShadow,
        armed && !transcribing && styles.keyArmed,
        transcribing && styles.keyTranscribing,
        analysisState === "denied" && !armed && styles.keyBlocked,
        pressed && styles.pressed,
      ]}
    >
      <NeonTube
        color={transcribing ? "#7ef0b0" : ANALOG.neonIce}
        glow={transcribing ? "rgba(126,240,176,0.72)" : ANALOG.neonIceGlow}
        width={filamentWidth}
        height={2}
        active={armed}
        style={styles.filament}
      />
      <EarIcon active={armed} hearing={transcribing} />
      <View style={styles.armPip}>
        <NeonTube
          color={armed ? ANALOG.neonPeach : ANALOG.neonIce}
          glow={armed ? ANALOG.neonPeachGlow : ANALOG.neonIceGlow}
          width={4}
          height={4}
          active
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  key: {
    width: 48,
    height: 44,
    flexShrink: 0,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "rgba(120,180,255,0.8)",
    backgroundColor: ANALOG.keyMid,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  keyArmed: {
    borderColor: "#8ec2ff",
    backgroundColor: "rgba(120,180,255,0.16)",
  },
  keyTranscribing: {
    borderColor: "#7ef0b0",
    backgroundColor: "rgba(126,240,176,0.16)",
  },
  keyBlocked: {
    borderColor: "rgba(255,71,87,0.55)",
  },
  filament: {
    position: "absolute",
    top: 4,
  },
  armPip: {
    position: "absolute",
    bottom: 4,
    right: 5,
  },
  pressed: {
    opacity: 0.72,
  },
});
