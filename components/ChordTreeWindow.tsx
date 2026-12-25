import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useMemo, useRef } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ANALOG, NeonTube } from "./AnalogHardware";
import { PitchLabels, PITCH_GUTTER } from "./PitchLabels";
import { Playhead } from "./Playhead";
import { ScratchBar } from "./ScratchBar";
import { StaffGrid } from "./StaffGrid";
import { TreeSoloSwitch } from "./TreeSoloSwitch";
import { colors } from "@/constants/colors";
import { font, weight } from "@/constants/typography";
import type { ChordTreeNode, HarmonicTreeAnalysis } from "@/lib/music/chordTree";
import type { PatternNote, Resolution } from "@/lib/music/sequencer";

interface ChordTreeWindowProps {
  visible: boolean;
  tree: HarmonicTreeAnalysis;
  pattern: PatternNote[];
  variationNotes: PatternNote[];
  variationIndex: number;
  windowStart: number;
  resolution: Resolution;
  steps: number;
  running: boolean;
  timeline: number | null;
  /** independent solos: neither soloed = both sets play */
  soloOriginal: boolean;
  soloTree: boolean;
  onSoloOriginalChange: (solo: boolean) => void;
  onSoloTreeChange: (solo: boolean) => void;
  /** where the main grid sits on screen — the window parks its grid in the same rect */
  gridRect: { x: number; y: number; width: number; height: number };
  viewStart: number;
  visibleColumns: number;
  /** pitch rows the main grid settled on — the gutter must match them exactly */
  gridRows: number;
  onScrub: (step: number) => void;
  onScrollWindow: (delta: number) => void;
  /** the same editing handlers the main grid uses, so notes can be lengthened and deleted here */
  editing: {
    interactive: boolean;
    selected: PatternNote[];
    onToggle: (pitch: number, step: number) => void;
    onSelect: (notes: PatternNote[]) => void;
    onHold: (note: PatternNote) => void;
    onResize: (pitch: number, step: number, length: number) => void;
    onMove: (pitch: number, step: number, toPitch: number, toStep: number) => void;
  };
  onChangeVariation: (index: number) => void;
  onCommitVariation: () => void;
  onTogglePlay: () => void;
  onClose: () => void;
}

const ROLE_COLOR: Record<ChordTreeNode["role"], { color: string; glow: string }> = {
  tonic: { color: ANALOG.neonIce, glow: ANALOG.neonIceGlow },
  predom: { color: ANALOG.neonMint, glow: ANALOG.neonMintGlow },
  dom: { color: "#ffb833", glow: "rgba(255,176,32,0.72)" },
  color: { color: ANALOG.neonLilac, glow: ANALOG.neonLilacGlow },
};

function BackIcon() {
  if (Platform.OS === "web") {
    return React.createElement(
      "svg",
      {
        viewBox: "0 0 24 24",
        width: 18,
        height: 18,
        "aria-hidden": "true",
        style: { filter: `drop-shadow(0 0 5px ${ANALOG.neonIceGlow})` },
      },
      React.createElement("path", {
        d: "M19 12H5.5M11 6.5 5.2 12l5.8 5.5",
        fill: "none",
        stroke: ANALOG.bone,
        strokeWidth: "1.9",
        strokeLinecap: "round",
        strokeLinejoin: "round",
      }),
    );
  }
  return <Text style={{ color: ANALOG.bone, fontSize: 16 }}>←</Text>;
}

function AuditionIcon({ running }: { running: boolean }) {
  const stroke = running ? ANALOG.neonButter : ANALOG.neonMint;
  const glow = running ? ANALOG.neonButterGlow : ANALOG.neonMintGlow;
  if (Platform.OS === "web") {
    return React.createElement(
      "svg",
      {
        viewBox: "0 0 24 24",
        width: 16,
        height: 16,
        "aria-hidden": "true",
        style: { filter: `drop-shadow(0 0 6px ${glow})` },
      },
      running
        ? React.createElement(
            "g",
            null,
            React.createElement("rect", {
              x: "6.5",
              y: "5",
              width: "3.8",
              height: "14",
              rx: "1",
              fill: "rgba(254,240,184,0.28)",
              stroke,
              strokeWidth: "1.7",
            }),
            React.createElement("rect", {
              x: "13.7",
              y: "5",
              width: "3.8",
              height: "14",
              rx: "1",
              fill: "rgba(254,240,184,0.28)",
              stroke,
              strokeWidth: "1.7",
            }),
          )
        : React.createElement("polygon", {
            points: "6.8,5 19,12 6.8,19",
            fill: "rgba(187,247,208,0.24)",
            stroke,
            strokeWidth: "1.85",
            strokeLinejoin: "round",
          }),
    );
  }
  return <Text style={{ color: stroke, fontSize: 14 }}>{running ? "❚❚" : "▶"}</Text>;
}

/**
 * Dedicated full-screen Chordtree window:
 * Designed with generous dark negative space and zero control clutter, focusing
 * purely on the branching harmonic tree of the user's loop and swipeable
 * golden-orange harmonic variations.
 */
export function ChordTreeWindow({
  visible,
  tree,
  pattern,
  variationNotes,
  variationIndex,
  windowStart,
  resolution,
  steps,
  running,
  timeline,
  soloOriginal,
  soloTree,
  onSoloOriginalChange,
  onSoloTreeChange,
  gridRect,
  viewStart,
  visibleColumns,
  gridRows,
  onScrub,
  onScrollWindow,
  editing,
  onChangeVariation,
  onCommitVariation,
  onTogglePlay,
  onClose,
}: ChordTreeWindowProps) {
  const swipeRef = useRef<React.ComponentRef<typeof View>>(null);
  const total = tree.variations.length;
  const safeIndex = Math.min(Math.max(0, variationIndex), Math.max(0, total - 1));
  const activeVar = tree.variations[safeIndex] ?? tree.variations[0];
  const isVariation = safeIndex > 0 && !tree.empty;
  const activeNodes =
    isVariation && activeVar.nodes.length > 0 ? activeVar.nodes : tree.treeNodes;

  const occupiedPitches = useMemo(() => {
    const set = new Set<number>();
    for (const note of pattern) set.add(note.pitch);
    return set;
  }, [pattern]);

  const liveRef = useRef({ safeIndex, total, empty: tree.empty, onChangeVariation });
  liveRef.current = { safeIndex, total, empty: tree.empty, onChangeVariation };

  const stepVariation = (delta: -1 | 1): void => {
    const { safeIndex: cur, total: count, empty, onChangeVariation: change } = liveRef.current;
    if (empty || count <= 1) return;
    const next = (cur + delta + count) % count;
    change(next);
  };

  useEffect(() => {
    if (!visible || Platform.OS !== "web" || typeof window === "undefined") return;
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

    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") stepVariation(1);
      else if (e.key === "ArrowLeft") stepVariation(-1);
    };

    node.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", onKey);
    return () => {
      node.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, visible]);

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

  if (!visible) return null;

  const webSwipeStyle: ViewStyle | undefined =
    Platform.OS === "web" && !tree.empty
      ? ({ cursor: "grab", touchAction: "pan-y" } as unknown as ViewStyle)
      : undefined;

  return (
    <View
      ref={swipeRef}
      testID="chordtree-window"
      style={[styles.overlay, webSwipeStyle]}
      onStartShouldSetResponder={() => Platform.OS !== "web" && !tree.empty}
      onResponderGrant={onResponderGrant}
      onResponderRelease={onResponderRelease}
    >
      <View style={styles.wash} pointerEvents="none">
        <LinearGradient
          colors={["rgba(111,180,206,0.13)", "rgba(9,15,24,0)"]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 0.55 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={["rgba(255,176,32,0.08)", "rgba(9,15,24,0)"]}
          start={{ x: 0.5, y: 1 }}
          end={{ x: 0.5, y: 0.45 }}
          style={StyleSheet.absoluteFill}
        />
      </View>

      {/* top zone: back · tonal centre · audition */}
      <SafeAreaView edges={["top"]} style={styles.topZone} pointerEvents="box-none">
        <View style={styles.topBar}>
          <Pressable
            testID="chordtree-close-button"
            accessibilityRole="button"
            accessibilityLabel="back to loop"
            onPress={onClose}
            style={({ pressed }) => [styles.iconGhostBtn, pressed && styles.pressed]}
          >
            <BackIcon />
          </Pressable>

          <View style={styles.tonalCenter}>
            {!tree.empty ? (
              <>
                <Text style={styles.tonalKey}>{tree.keyLabel}</Text>
                <Text style={styles.tonalRoot}>{tree.fundamentalLabel}</Text>
              </>
            ) : null}
          </View>

          <Pressable
            testID="chordtree-audition-button"
            accessibilityRole="button"
            accessibilityLabel={running ? "pause audition" : "audition harmonies"}
            onPress={onTogglePlay}
            style={({ pressed }) => [styles.iconGhostBtn, pressed && styles.pressed]}
          >
            <AuditionIcon running={running} />
          </Pressable>
        </View>
      </SafeAreaView>

      {/* variation switcher parked above the scratch row */}
      <View style={[styles.switcherFloat, { top: Math.max(58, gridRect.y - 74) }]}>
        {!tree.empty ? (
          <View style={styles.switcherRow}>
            <Pressable
              testID="variation-prev"
              accessibilityRole="button"
              accessibilityLabel="previous harmony variation"
              onPress={() => stepVariation(-1)}
              style={({ pressed }) => [styles.arrowBtn, pressed && styles.pressed]}
            >
              <Text style={styles.arrowGlyph}>‹</Text>
            </Pressable>

            <View style={styles.switcherCenter}>
              <Text numberOfLines={1} style={[styles.varName, isVariation && styles.varNameActive]}>
                {activeVar.title}
              </Text>
              <View style={styles.dotsRow}>
                {tree.variations.map((v, idx) => {
                  const on = idx === safeIndex;
                  return (
                    <Pressable
                      key={v.id}
                      accessibilityRole="button"
                      accessibilityLabel={v.title}
                      onPress={() => onChangeVariation(idx)}
                      hitSlop={6}
                      style={[styles.dot, on && (idx > 0 ? styles.dotWarm : styles.dotSeed)]}
                    />
                  );
                })}
              </View>
            </View>

            <Pressable
              testID="variation-next"
              accessibilityRole="button"
              accessibilityLabel="next harmony variation"
              onPress={() => stepVariation(1)}
              style={({ pressed }) => [styles.arrowBtn, pressed && styles.pressed]}
            >
              <Text style={styles.arrowGlyph}>›</Text>
            </Pressable>

            {isVariation ? (
              <Pressable
                testID="variation-commit"
                accessibilityRole="button"
                accessibilityLabel="apply harmony variation"
                onPress={onCommitVariation}
                style={({ pressed }) => [styles.applyBtn, pressed && styles.pressed]}
              >
                <Text style={styles.applyText}>apply</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* scratch row, exactly where the main rail sits */}
      <View
        style={[
          styles.scratchFloat,
          { top: gridRect.y - 24, left: gridRect.x, width: gridRect.width },
        ]}
      >
        <ScratchBar
          viewStart={viewStart}
          visible={visibleColumns}
          steps={steps}
          resolution={resolution}
          onScrub={onScrub}
        />
      </View>

      {/* the grid, parked in the main grid's exact rect so mode changes don't jump */}
      <View
        style={[
          styles.gridFloat,
          {
            left: gridRect.x,
            top: gridRect.y,
            width: gridRect.width,
            height: gridRect.height,
          },
        ]}
      >
        <PitchLabels
          windowStart={windowStart}
          morph={0}
          occupiedPitches={occupiedPitches}
          rows={gridRows}
          onScroll={onScrollWindow}
        />

        <View style={styles.windowStage}>
          <StaffGrid
            windowStart={windowStart}
            pattern={pattern}
            variationNotes={variationNotes}
            highlightPcs={[]}
            selected={editing.selected}
            interactive={editing.interactive}
            viewStart={viewStart}
            visible={visibleColumns}
            resolution={resolution}
            steps={steps}
            hideClear
            onToggle={editing.onToggle}
            onSelect={editing.onSelect}
            onHoldNote={editing.onHold}
            onResize={editing.onResize}
            onMove={editing.onMove}
            onClear={() => {}}
            canClear={false}
          />
          <Playhead
            cursor={timeline}
            morph={0}
            viewStart={viewStart}
            visible={visibleColumns}
            recording={false}
          />
          {/* solo switches ride the very top of the grid */}
          <View style={styles.soloPill}>
            <TreeSoloSwitch
              compact
              soloOriginal={soloOriginal}
              soloTree={soloTree}
              onChangeOriginal={onSoloOriginalChange}
              onChangeTree={onSoloTreeChange}
            />
          </View>
        </View>
      </View>

      {/* harmonic map in the space under the grid */}
      <View
        style={[styles.diagramFloat, { top: gridRect.y + gridRect.height + 8 }]}
      >
          {/* Open negative-space harmonic branching map */}
          <View style={styles.treeSpace}>
            {!tree.empty && activeNodes.length > 0 ? (
              <View style={styles.treeDiagram}>
                <View style={styles.rootPill}>
                  <NeonTube
                    color={isVariation ? "#ffb833" : ANALOG.neonIce}
                    glow={isVariation ? "rgba(255,176,32,0.75)" : ANALOG.neonIceGlow}
                    width={5}
                    height={5}
                  />
                  <Text style={styles.rootPillText}>{tree.tonicName}</Text>
                </View>

                <View style={styles.stemVertical} />

                <View style={styles.branchesRow}>
                  {activeNodes.length > 1 ? <View style={styles.branchBar} /> : null}
                  {activeNodes.map((node) => {
                    const accent = ROLE_COLOR[node.role];
                    return (
                      <View key={`branch-${node.measure}`} style={styles.branchCol}>
                        <View style={styles.branchDrop} />
                        <View style={styles.nodeCard}>
                          <NeonTube
                            color={accent.color}
                            glow={accent.glow}
                            width={10}
                            height={1.8}
                          />
                          <Text style={styles.nodeSymbol}>{node.symbol}</Text>
                          <Text style={[styles.nodeRoman, { color: accent.color }]}>
                            {node.roman}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "#070c14",
    zIndex: 120,
  },
  wash: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
  topZone: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 14,
    zIndex: 6,
  },
  switcherFloat: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 6,
  },
  scratchFloat: {
    position: "absolute",
    height: 20,
    zIndex: 6,
  },
  gridFloat: {
    position: "absolute",
    flexDirection: "row",
    borderRadius: 0,
    borderWidth: 1,
    borderColor: ANALOG.rimStrong,
    backgroundColor: "#141a21",
    overflow: "hidden",
    zIndex: 4,
  },
  windowStage: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: "#151c23",
  },
  soloPill: {
    position: "absolute",
    top: 4,
    right: 8,
    zIndex: 36,
  },
  diagramFloat: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 8,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 6,
  },
  topBar: {
    height: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  iconGhostBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(196,245,255,0.18)",
    backgroundColor: "rgba(20,26,32,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  tonalCenter: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  tonalKey: {
    color: colors.cream,
    fontFamily: font.thin,
    fontWeight: weight.thin,
    fontSize: 19,
    letterSpacing: 2.2,
    textTransform: "lowercase",
  },
  tonalRoot: {
    color: ANALOG.inkSoft,
    fontFamily: font.mono,
    fontSize: 10,
    letterSpacing: 1.2,
  },
  treeSpace: {
    minHeight: 92,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  treeDiagram: {
    width: "100%",
    alignItems: "center",
  },
  rootPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(196,245,255,0.22)",
    backgroundColor: "rgba(14,20,28,0.72)",
  },
  rootPillText: {
    color: ANALOG.bone,
    fontFamily: font.medium,
    fontSize: 12,
    letterSpacing: 1.6,
  },
  stemVertical: {
    width: 1,
    height: 16,
    backgroundColor: "rgba(196,245,255,0.28)",
  },
  branchesRow: {
    position: "relative",
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-around",
    width: "100%",
    maxWidth: 340,
  },
  branchBar: {
    position: "absolute",
    top: 0,
    left: "14%",
    right: "14%",
    height: 1,
    backgroundColor: "rgba(196,245,255,0.24)",
  },
  branchCol: {
    alignItems: "center",
    minWidth: 58,
  },
  branchDrop: {
    width: 1,
    height: 14,
    backgroundColor: "rgba(196,245,255,0.24)",
  },
  nodeCard: {
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    backgroundColor: "rgba(14,20,28,0.62)",
    minWidth: 56,
  },
  nodeSymbol: {
    color: ANALOG.bone,
    fontFamily: font.thin,
    fontSize: 16,
    letterSpacing: 0.6,
  },
  nodeRoman: {
    fontFamily: font.mono,
    fontSize: 8.5,
    letterSpacing: 1,
  },
  switcherRow: {
    width: "100%",
    maxWidth: 320,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
  },
  arrowBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(20,26,32,0.58)",
    alignItems: "center",
    justifyContent: "center",
  },
  arrowGlyph: {
    color: ANALOG.bone,
    fontSize: 18,
    lineHeight: 20,
    fontFamily: font.light,
  },
  switcherCenter: {
    flex: 1,
    alignItems: "center",
    gap: 8,
  },
  varName: {
    color: ANALOG.ink,
    fontFamily: font.light,
    fontSize: 14,
    letterSpacing: 2.2,
    textTransform: "lowercase",
  },
  varNameActive: {
    color: "#ffc857",
    textShadowColor: "rgba(255,176,32,0.55)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  dotsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: "rgba(144,175,180,0.28)",
  },
  dotSeed: {
    width: 14,
    backgroundColor: "#3b8bff",
  },
  dotWarm: {
    width: 14,
    backgroundColor: "#ffb833",
  },
  applyBtn: {
    height: 32,
    paddingHorizontal: 22,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,184,51,0.52)",
    backgroundColor: "rgba(255,176,32,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  applyText: {
    color: "#ffd166",
    fontFamily: font.mono,
    fontSize: 10,
    letterSpacing: 1.8,
    textTransform: "lowercase",
  },
  applyPlaceholder: {
    height: 32,
  },
  pressed: {
    opacity: 0.68,
  },
});
