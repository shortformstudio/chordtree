import React, { useEffect, useRef } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from "react-native";

import {
  ANALOG,
  analogKeyWebShadow,
  analogShellWebShadow,
  analogWellWebShadow,
  MetalFaceplate,
  NeonTube,
} from "./AnalogHardware";
import { font, weight } from "@/constants/typography";
import type { AudioAnalysisState } from "@/hooks/useAudioAnalysis";
import type { ChordTreeNode, HarmonicTreeAnalysis } from "@/lib/music/chordTree";

interface ChordTreePanelProps {
  tree: HarmonicTreeAnalysis;
  variationIndex: number;
  onChangeVariation: (index: number) => void;
  onCommitVariation: () => void;
  listening: boolean;
  analysisState: AudioAnalysisState;
}

const ROLE_NEON: Record<ChordTreeNode["role"], { color: string; glow: string }> = {
  tonic: { color: ANALOG.neonIce, glow: ANALOG.neonIceGlow },
  predom: { color: ANALOG.neonMint, glow: ANALOG.neonMintGlow },
  dom: { color: "#ffc44d", glow: "rgba(255,176,32,0.72)" },
  color: { color: ANALOG.neonLilac, glow: ANALOG.neonLilacGlow },
};

const micDiagnostic: Partial<Record<AudioAnalysisState, string>> = {
  requesting: "asking for microphone…",
  denied: "microphone blocked — allow mic access in browser",
  unsupported: "live audio capture requires web or native dev build",
};

/**
 * Second analog module:
 * Analyzes the user's locked-in envelope for tonal center, fundamental Hz,
 * psychoacoustic dissonance %, and branching chord-tree progression, and lets
 * the user swipe horizontally through harmonic variations rendered on the grid
 * in warm orange-yellow note blocks.
 */
export function ChordTreePanel({
  tree,
  variationIndex,
  onChangeVariation,
  onCommitVariation,
  listening,
  analysisState,
}: ChordTreePanelProps) {
  const swipeRef = useRef<React.ComponentRef<typeof View>>(null);
  const total = tree.variations.length;
  const safeIndex = Math.min(Math.max(0, variationIndex), Math.max(0, total - 1));
  const activeVar = tree.variations[safeIndex] ?? tree.variations[0];
  const isVariation = safeIndex > 0 && !tree.empty;

  const liveRef = useRef({ safeIndex, total, empty: tree.empty, onChangeVariation });
  liveRef.current = { safeIndex, total, empty: tree.empty, onChangeVariation };

  const stepVariation = (delta: -1 | 1): void => {
    const { safeIndex: cur, total: count, empty, onChangeVariation: change } = liveRef.current;
    if (empty || count <= 1) return;
    const next = (cur + delta + count) % count;
    change(next);
  };

  // Horizontal pointer/touch swipe across the variation strip on Web
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const node = swipeRef.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;

    let startX: number | null = null;
    let pointerId: number | null = null;

    const down = (e: PointerEvent): void => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("button,[role='button']")) return;
      pointerId = e.pointerId;
      startX = e.clientX;
    };

    const up = (e: PointerEvent): void => {
      if (pointerId === null || e.pointerId !== pointerId || startX === null) return;
      const dx = e.clientX - startX;
      pointerId = null;
      startX = null;
      if (Math.abs(dx) >= 24) {
        stepVariation(dx < 0 ? 1 : -1);
      }
    };

    const cancel = (): void => {
      pointerId = null;
      startX = null;
    };

    node.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      node.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
  }, []);

  // Native horizontal swipe fallback
  const nativeStartX = useRef<number | null>(null);
  const onResponderGrant = (e: GestureResponderEvent): void => {
    if (Platform.OS === "web") return;
    nativeStartX.current = e.nativeEvent.pageX;
  };
  const onResponderRelease = (e: GestureResponderEvent): void => {
    if (Platform.OS === "web" || nativeStartX.current === null) return;
    const dx = e.nativeEvent.pageX - nativeStartX.current;
    nativeStartX.current = null;
    if (Math.abs(dx) >= 24) {
      stepVariation(dx < 0 ? 1 : -1);
    }
  };

  const shownDissonance = isVariation ? activeVar.dissonancePct : tree.dissonancePct;
  const dissonanceFill = `${Math.min(100, Math.max(8, shownDissonance))}%` as `${number}%`;
  const diag = !listening ? micDiagnostic[analysisState] : null;

  const webSwipeCursor: ViewStyle | undefined =
    Platform.OS === "web" && !tree.empty
      ? ({ cursor: "grab", touchAction: "pan-y" } as unknown as ViewStyle)
      : undefined;

  return (
    <View testID="chord-tree-panel" style={[styles.shell, analogShellWebShadow]}>
      <MetalFaceplate screws screwInset={5} screwSize={7} washOpacity={0.18} />

      {/* Row 1: Harmonic Fundamentals + Dissonance Meter */}
      <View style={[styles.telemetryWell, analogWellWebShadow]}>
        <View style={styles.fundamentalsRow}>
          <View style={styles.keyCluster}>
            <NeonTube
              color={isVariation ? "#ffb326" : ANALOG.neonIce}
              glow={isVariation ? "rgba(255,176,32,0.75)" : ANALOG.neonIceGlow}
              width={6}
              height={6}
            />
            <Text numberOfLines={1} style={styles.keyText}>
              {listening ? "listening · step 0 → loop" : diag ?? tree.keyLabel}
            </Text>
            {!tree.empty && !diag && !listening ? (
              <Text numberOfLines={1} style={styles.fundMeta}>
                · root {tree.fundamentalLabel} ({tree.fundamentalHz}Hz) · {tree.intervals.join(" ")} · {tree.cadence}
              </Text>
            ) : null}
          </View>

          <View style={styles.dissonanceCluster}>
            <Text style={styles.dissonanceLabel}>
              {tree.empty ? "0% tension" : `${shownDissonance}% tension`}
            </Text>
            <View style={styles.dissonanceTrack}>
              <View
                style={[
                  styles.dissonanceFill,
                  {
                    width: tree.empty ? "6%" : dissonanceFill,
                    backgroundColor:
                      shownDissonance >= 55
                        ? "#ffb326"
                        : shownDissonance >= 30
                          ? ANALOG.neonButter
                          : ANALOG.neonMint,
                  },
                ]}
              />
            </View>
          </View>
        </View>

        {/* Row 2: Branching Chord Tree Nodes across Measures */}
        <View style={styles.treeRow}>
          {tree.treeNodes.length === 0 ? (
            <Text numberOfLines={1} style={styles.treeEmpty}>
              {listening
                ? "sing or play — notes map onto the grid in real time"
                : "chord tree · lock notes on the grid or tap the ear to transcribe"}
            </Text>
          ) : (
            tree.treeNodes.map((node, idx) => {
              const neon = ROLE_NEON[node.role];
              return (
                <React.Fragment key={`node-${node.measure}`}>
                  {idx > 0 ? <Text style={styles.treeBranch}>─▸</Text> : null}
                  <View style={styles.treeNode}>
                    <NeonTube color={neon.color} glow={neon.glow} width={4} height={4} />
                    <Text style={styles.nodeMeasure}>m{node.measure}</Text>
                    <Text style={styles.nodeRoman}>{node.roman}</Text>
                    <Text style={styles.nodeSymbol}>{node.symbol}</Text>
                  </View>
                </React.Fragment>
              );
            })
          )}
        </View>
      </View>

      {/* Row 3: Swipeable Variation Deck (displays warm orange-yellow blocks on grid) */}
      <View
        ref={swipeRef}
        testID="variation-swipe-deck"
        onStartShouldSetResponder={() => Platform.OS !== "web" && !tree.empty}
        onResponderGrant={onResponderGrant}
        onResponderRelease={onResponderRelease}
        style={[styles.swipeDeck, analogWellWebShadow, webSwipeCursor]}
      >
        <Pressable
          testID="variation-prev"
          accessibilityRole="button"
          accessibilityLabel="previous harmonic variation"
          disabled={tree.empty}
          onPress={() => stepVariation(-1)}
          style={({ pressed }) => [
            styles.navBtn,
            analogKeyWebShadow,
            tree.empty && styles.navDisabled,
            pressed && !tree.empty && styles.pressed,
          ]}
        >
          <Text style={styles.navGlyph}>‹</Text>
        </Pressable>

        <View style={styles.variationCenter}>
          <View style={styles.variationTitleRow}>
            <NeonTube
              color={isVariation ? "#ffb326" : "#4799ff"}
              glow={isVariation ? "rgba(255,176,32,0.8)" : "rgba(71,153,255,0.75)"}
              width={10}
              height={2.5}
            />
            <Text numberOfLines={1} style={[styles.variationTitle, isVariation && styles.variationTitleWarm]}>
              {tree.empty ? "variations idle" : `${safeIndex === 0 ? "seed" : `v${safeIndex}/${total - 1}`} · ${activeVar.title}`}
            </Text>
          </View>
          <Text numberOfLines={1} style={styles.variationSub}>
            {activeVar.subtitle}
          </Text>
        </View>

        {isVariation ? (
          <Pressable
            testID="variation-commit"
            accessibilityRole="button"
            accessibilityLabel="lock variation into grid"
            onPress={onCommitVariation}
            style={({ pressed }) => [
              styles.commitBtn,
              analogKeyWebShadow,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.commitText}>lock</Text>
          </Pressable>
        ) : null}

        <Pressable
          testID="variation-next"
          accessibilityRole="button"
          accessibilityLabel="next harmonic variation"
          disabled={tree.empty}
          onPress={() => stepVariation(1)}
          style={({ pressed }) => [
            styles.navBtn,
            analogKeyWebShadow,
            tree.empty && styles.navDisabled,
            pressed && !tree.empty && styles.pressed,
          ]}
        >
          <Text style={styles.navGlyph}>›</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: "relative",
    overflow: "hidden",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.metal2,
  },
  telemetryWell: {
    borderRadius: 7,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 4,
    zIndex: 1,
  },
  fundamentalsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  keyCluster: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    overflow: "hidden",
  },
  keyText: {
    color: ANALOG.bone,
    fontFamily: font.medium,
    fontWeight: weight.medium,
    fontSize: 10,
    letterSpacing: 0.7,
    textTransform: "lowercase",
  },
  fundMeta: {
    flex: 1,
    color: ANALOG.inkSoft,
    fontFamily: font.mono,
    fontSize: 7.5,
    letterSpacing: 0.4,
    textTransform: "lowercase",
  },
  dissonanceCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexShrink: 0,
  },
  dissonanceLabel: {
    color: ANALOG.inkSoft,
    fontFamily: font.mono,
    fontSize: 7.5,
    letterSpacing: 0.5,
    fontVariant: ["tabular-nums"],
  },
  dissonanceTrack: {
    width: 34,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#161d24",
    overflow: "hidden",
  },
  dissonanceFill: {
    height: "100%",
    borderRadius: 2,
  },
  treeRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "nowrap",
    overflow: "hidden",
    minHeight: 16,
    gap: 3,
  },
  treeEmpty: {
    color: ANALOG.inkMuted,
    fontFamily: font.mono,
    fontSize: 7.8,
    letterSpacing: 0.5,
    textTransform: "lowercase",
  },
  treeBranch: {
    color: ANALOG.inkMuted,
    fontFamily: font.mono,
    fontSize: 8,
  },
  treeNode: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.07)",
    backgroundColor: "#121820",
  },
  nodeMeasure: {
    color: ANALOG.inkMuted,
    fontFamily: font.mono,
    fontSize: 7,
  },
  nodeRoman: {
    color: ANALOG.neonIce,
    fontFamily: font.mono,
    fontSize: 8,
  },
  nodeSymbol: {
    color: ANALOG.bone,
    fontFamily: font.medium,
    fontSize: 8.5,
  },
  swipeDeck: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
    paddingHorizontal: 5,
    paddingVertical: 4,
    zIndex: 1,
  },
  navBtn: {
    width: 26,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: ANALOG.rimStrong,
    backgroundColor: ANALOG.keyMid,
    alignItems: "center",
    justifyContent: "center",
  },
  navDisabled: {
    opacity: 0.38,
  },
  navGlyph: {
    color: ANALOG.bone,
    fontSize: 15,
    lineHeight: 17,
    fontFamily: font.medium,
  },
  variationCenter: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 2,
  },
  variationTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  variationTitle: {
    flex: 1,
    color: ANALOG.bone,
    fontFamily: font.medium,
    fontWeight: weight.medium,
    fontSize: 9.5,
    letterSpacing: 0.7,
    textTransform: "lowercase",
  },
  variationTitleWarm: {
    color: "#ffc857",
    textShadowColor: "rgba(255,176,32,0.55)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6,
  },
  variationSub: {
    color: ANALOG.inkSoft,
    fontFamily: font.mono,
    fontSize: 7.5,
    letterSpacing: 0.4,
    marginTop: 1,
    textTransform: "lowercase",
  },
  commitBtn: {
    height: 28,
    paddingHorizontal: 9,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255,196,77,0.65)",
    backgroundColor: ANALOG.keyMid,
    alignItems: "center",
    justifyContent: "center",
  },
  commitText: {
    color: "#ffc857",
    fontFamily: font.mono,
    fontSize: 8.5,
    letterSpacing: 0.9,
    textTransform: "lowercase",
  },
  pressed: {
    opacity: 0.72,
  },
});
