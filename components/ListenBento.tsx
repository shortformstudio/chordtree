import React from "react";
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";

import {
  ANALOG,
  analogKeyWebShadow,
  analogShellWebShadow,
  analogWellWebShadow,
  MetalFaceplate,
  NeonTube,
} from "./AnalogHardware";
import { font, weight } from "@/constants/typography";
import type { PerformanceSummary } from "@/lib/music/analysis";
import type { AudioAnalysisState } from "@/hooks/useAudioAnalysis";

interface ListenBentoProps {
  listening: boolean;
  onToggleListen: () => void;
  running: boolean;
  onTogglePlay: () => void;
  summary: PerformanceSummary | null;
  analysisState: AudioAnalysisState;
  level: number;
}

const analysisHint: Partial<Record<AudioAnalysisState, string>> = {
  requesting: "asking for the microphone…",
  denied: "microphone blocked — allow it in the browser to listen",
  unsupported: "live audio runs in the web build and in a native dev build",
};

/**
 * Heavyweight machined analog transport deck: listen/view and play/stop,
 * corner-bolted with recessed OLED readout and sparse pastel neon-tube indicators.
 */
export function ListenBento({
  listening,
  onToggleListen,
  running,
  onTogglePlay,
  summary,
  analysisState,
  level,
}: ListenBentoProps) {
  const hint = analysisHint[analysisState];
  const theoryLine = summary
    ? `${summary.key} · ${summary.meter} · ${summary.bpm} bpm · ${summary.pulse} pulse · ${summary.cadence} cadence · ${summary.noteCount} ${summary.noteCount === 1 ? "note" : "notes"}`
    : null;

  return (
    <View style={[styles.bento, analogShellWebShadow]}>
      <MetalFaceplate screws screwInset={6} screwSize={8} washOpacity={0.2} />

      <View style={styles.buttons}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={listening ? "view the performed notes" : "listen to a performance"}
          onPress={onToggleListen}
          style={({ pressed }) => [
            styles.button,
            analogKeyWebShadow,
            listening && styles.listenOn,
            pressed && styles.pressed,
          ]}
        >
          <NeonTube
            color={ANALOG.neonPeach}
            glow={ANALOG.neonPeachGlow}
            width={26}
            height={2}
            active={listening}
            style={styles.switchFilament}
          />
          <View style={styles.listenBars}>
            {[0.42, 0.78, 1, 0.62].map((factor, index) => {
              const barH =
                5 + Math.round(13 * factor * (listening ? Math.max(0.24, level) : 0.2));
              const webBarGlow: ViewStyle | undefined =
                Platform.OS === "web" && listening
                  ? ({
                      boxShadow: `0 0 6px ${ANALOG.neonPeach}, 0 0 12px ${ANALOG.neonPeachGlow}`,
                    } as unknown as ViewStyle)
                  : undefined;
              return (
                <View
                  key={index}
                  style={[
                    styles.listenBar,
                    {
                      height: barH,
                      backgroundColor: listening
                        ? ANALOG.neonPeach
                        : "rgba(254,205,211,0.42)",
                    },
                    webBarGlow,
                  ]}
                />
              );
            })}
          </View>
          <Text style={[styles.buttonLabel, listening && styles.listenLabelOn]}>
            {listening ? "view" : "listen"}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={running ? "stop the loop" : "play the loop"}
          onPress={onTogglePlay}
          style={({ pressed }) => [
            styles.button,
            analogKeyWebShadow,
            running && styles.playOn,
            pressed && styles.pressed,
          ]}
        >
          <NeonTube
            color={ANALOG.neonMint}
            glow={ANALOG.neonMintGlow}
            width={26}
            height={2}
            active={running}
            style={styles.switchFilament}
          />
          <Text style={[styles.playGlyph, running && styles.playGlyphOn]}>
            {running ? "■" : "▶"}
          </Text>
          <Text style={[styles.buttonLabel, running && styles.playLabelOn]}>
            {running ? "stop" : "play"}
          </Text>
        </Pressable>
      </View>

      <View style={[styles.readoutWell, analogWellWebShadow]}>
        <Text style={styles.readout} numberOfLines={2}>
          {listening
            ? "listening — hum or play, then tap view to pull up the notes"
            : hint ?? theoryLine ?? "listen to transcribe · play the written loop"}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bento: {
    position: "relative",
    overflow: "hidden",
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.metal2,
  },
  buttons: {
    flexDirection: "row",
    gap: 10,
    zIndex: 1,
  },
  button: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ANALOG.rimStrong,
    backgroundColor: ANALOG.keyMid,
    overflow: "hidden",
  },
  switchFilament: {
    position: "absolute",
    top: 3,
  },
  listenOn: {
    borderColor: "rgba(254,205,211,0.58)",
  },
  playOn: {
    borderColor: "rgba(187,247,208,0.58)",
  },
  listenBars: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 2,
    height: 18,
  },
  listenBar: {
    width: 3,
    borderRadius: 1.5,
  },
  buttonLabel: {
    color: ANALOG.bone,
    fontSize: 13.5,
    letterSpacing: 2.3,
    fontFamily: font.light,
    textTransform: "lowercase",
  },
  listenLabelOn: {
    color: ANALOG.neonPeach,
    fontFamily: font.medium,
    fontWeight: weight.medium,
    textShadowColor: ANALOG.neonPeachGlow,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  playGlyph: {
    color: ANALOG.neonMint,
    fontSize: 14,
    textShadowColor: ANALOG.neonMintGlow,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 7,
  },
  playGlyphOn: {
    color: ANALOG.neonMint,
  },
  playLabelOn: {
    color: ANALOG.neonMint,
    fontFamily: font.medium,
    fontWeight: weight.medium,
    textShadowColor: ANALOG.neonMintGlow,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  readoutWell: {
    borderRadius: 6,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
    paddingHorizontal: 9,
    paddingVertical: 5,
    zIndex: 1,
  },
  readout: {
    color: ANALOG.inkSoft,
    fontSize: 8.5,
    lineHeight: 12,
    letterSpacing: 0.8,
    fontFamily: font.mono,
    textTransform: "lowercase",
  },
  pressed: {
    opacity: 0.72,
  },
});
