import React, { useEffect, useState } from "react";
import { Platform, StyleSheet, Text, type TextStyle, View } from "react-native";

import {
  ANALOG,
  analogShellWebShadow,
  analogWellWebShadow,
  MetalFaceplate,
  NeonTube,
} from "./AnalogHardware";
import { font } from "@/constants/typography";
import type { MarqueePhase } from "@/hooks/useChordtry";
import type { AudioAnalysisState } from "@/hooks/useAudioAnalysis";
import { SEGMENT_RAMP } from "./MicPickupIndicator";

const LADDER_RED = "#ff4757";

/** The mic pickup ladder that mirrors the top-right indicator, live in the window. */
function MicLadder({ state, level }: { state: AudioAnalysisState; level: number }) {
  const safeLevel = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
  const litCount =
    state === "active" && safeLevel > 0.03
      ? Math.min(SEGMENT_RAMP.length, Math.max(1, Math.ceil(safeLevel * SEGMENT_RAMP.length)))
      : 0;

  return (
    <View testID="marquee-mic-ladder" accessibilityLabel={`microphone level ${Math.round(safeLevel * 100)} percent`} style={styles.ladder}>
      {SEGMENT_RAMP.map((segment, index) => {
        const lit = index < litCount;
        const idleRed = litCount === 0 && index <= 1;
        const background = lit ? segment.color : idleRed ? LADDER_RED : "rgba(144,175,180,0.16)";
        const glow =
          Platform.OS === "web" && (lit || idleRed)
            ? ({
                boxShadow: `0 0 4px ${background}`,
              } as unknown as TextStyle)
            : undefined;
        return (
          <View
            key={`ladder-${index}`}
            style={[
              styles.ladderSeg,
              {
                backgroundColor: background,
                opacity: lit || idleRed ? 1 : 0.5,
                height: 4 + Math.round((index / (SEGMENT_RAMP.length - 1)) * 7),
              },
              glow,
            ]}
          />
        );
      })}
    </View>
  );
}

interface StatusMarqueeProps {
  text: string;
  phase: MarqueePhase;
  /** live mic state + level, rendered as the ladder on the right of the window */
  micState?: AudioAnalysisState;
  micLevel?: number;
}

const PHASE_ACCENT: Record<MarqueePhase, { color: string; glow: string; ink: string }> = {
  cta: { color: ANALOG.neonIce, glow: ANALOG.neonIceGlow, ink: "#c8e0e5" },
  listening: { color: ANALOG.neonPeach, glow: ANALOG.neonPeachGlow, ink: "#ffd9df" },
  transposing: { color: ANALOG.neonButter, glow: ANALOG.neonButterGlow, ink: "#fff2be" },
  done: { color: "#fff0b3", glow: "rgba(255,232,148,0.86)", ink: "#fff6dc" },
  playing: { color: ANALOG.neonMint, glow: ANALOG.neonMintGlow, ink: "#d4fbe3" },
  paused: { color: ANALOG.neonButter, glow: ANALOG.neonButterGlow, ink: "#fef0b8" },
  matrix: { color: "#9beeff", glow: "rgba(126,238,255,0.8)", ink: "#d7f8ff" },
  info: { color: ANALOG.neonLilac, glow: ANALOG.neonLilacGlow, ink: "#ebdfff" },
  armed: { color: "#f0a6ff", glow: "rgba(240,166,255,0.82)", ink: "#f7d6ff" },
};

/**
 * Recessed analog OLED Status Marquee Info Window (placed right where the
 * 16th/32nd/64th bank used to sit, directly above the glowing Chordtree button):
 * Continuously reflects each live process (`press the ear to transpose` ->
 * `listening..` -> `transposing..` -> `done.  want the chordtree?` -> matrix/transport).
 */
export function StatusMarquee({ text, phase, micState = "idle", micLevel = 0 }: StatusMarqueeProps) {
  const accent = PHASE_ACCENT[phase] ?? PHASE_ACCENT.cta;
  const [wellWidth, setWellWidth] = useState(0);
  const [textWidth, setTextWidth] = useState(0);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    if (document.getElementById("chordtree-marquee-keyframes")) return;
    const style = document.createElement("style");
    style.id = "chordtree-marquee-keyframes";
    style.textContent = `
      @keyframes chordtreeMarqueeSlide {
        0%, 18% { transform: translateX(0px); }
        78%, 92% { transform: translateX(var(--marquee-shift, 0px)); }
        100% { transform: translateX(0px); }
      }
    `;
    document.head.appendChild(style);
  }, []);

  const overflowPx = Math.max(0, textWidth - Math.max(0, wellWidth - 26));
  const shouldScroll = Platform.OS === "web" && overflowPx > 4;

  const webMarqueeAnim: TextStyle | undefined =
    Platform.OS === "web"
      ? ({
          whiteSpace: "nowrap",
          textShadow: `0 0 8px ${accent.glow}`,
          ...(shouldScroll
            ? {
                "--marquee-shift": `-${Math.round(overflowPx + 10)}px`,
                animation: "chordtreeMarqueeSlide 5.6s ease-in-out infinite",
              }
            : {}),
        } as unknown as TextStyle)
      : undefined;

  return (
    <View testID="status-marquee" style={[styles.shell, analogShellWebShadow]}>
      <MetalFaceplate washOpacity={0.14} />

      <View
        onLayout={(e) => setWellWidth(e.nativeEvent.layout.width)}
        style={[
          styles.well,
          analogWellWebShadow,
          phase === "done" && styles.wellDone,
          phase === "listening" && styles.wellListening,
        ]}
      >
        <NeonTube
          color={accent.color}
          glow={accent.glow}
          width={5}
          height={5}
          active
          style={styles.pip}
        />

        <View style={styles.viewport}>
          <Text
            testID="status-marquee-text"
            numberOfLines={2}
            onLayout={(e) => setTextWidth(e.nativeEvent.layout.width)}
            style={[
              styles.text,
              { color: accent.ink },
              webMarqueeAnim,
            ]}
          >
            {text}
          </Text>
        </View>

        <MicLadder state={micState} level={micLevel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    minWidth: 118,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.metal2,
    padding: 3,
    overflow: "hidden",
  },
  well: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 7,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
    overflow: "hidden",
    zIndex: 1,
  },
  wellDone: {
    borderColor: "rgba(255,240,179,0.42)",
  },
  wellListening: {
    borderColor: "rgba(254,205,211,0.38)",
  },
  pip: {
    flexShrink: 0,
  },
  viewport: {
    flex: 1,
    overflow: "hidden",
    justifyContent: "center",
  },
  text: {
    fontFamily: font.mono,
    fontSize: 8.6,
    lineHeight: 11.5,
    letterSpacing: 0.4,
    textTransform: "lowercase",
  },
  ladder: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 1.5,
    height: 13,
    flexShrink: 0,
    paddingLeft: 2,
  },
  ladderSeg: {
    width: 2.6,
    borderRadius: 1.2,
  },
});
