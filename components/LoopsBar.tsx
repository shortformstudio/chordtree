import React from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from "react-native";

import {
  ANALOG,
  analogKeyWebShadow,
  analogShellWebShadow,
  analogWellWebShadow,
  MetalFaceplate,
  NeonTube,
} from "./AnalogHardware";
import { font, weight } from "@/constants/typography";
import { MetronomeKey } from "./MetronomeKey";
import { TempoControl } from "./TempoControl";
import { PlayPaddle } from "./VoiceKnobs";
import type { SavedLoop } from "@/lib/loops";

interface LoopsBarProps {
  loops: SavedLoop[];
  canSave: boolean;
  highlightTree?: boolean;
  bpm: number;
  onSetBpm: (bpm: number) => void;
  metronomeOn: boolean;
  onToggleMetronome: () => void;
  running: boolean;
  paused: boolean;
  onTogglePlayPause: () => void;
  onOpenLibrary?: () => void;
  onSave: () => void;
  onLoad: (id: string) => void;
  onDelete: (id: string) => void;
  onOpenChordTree: () => void;
}

/** Luminous yellow / cream-white glowing harmonic branching tree icon. */
function GlowingTreeIcon({ emphasized }: { emphasized: boolean }) {
  const stroke = "#faf6e8";
  const nodeFill = "#ffe588";
  const glow = emphasized
    ? "drop-shadow(0 0 6px rgba(255,235,156,0.95)) drop-shadow(0 0 12px rgba(255,210,96,0.65))"
    : "drop-shadow(0 0 4px rgba(255,235,160,0.78))";

  if (Platform.OS === "web") {
    return React.createElement(
      "svg",
      {
        viewBox: "0 0 24 24",
        width: 17,
        height: 17,
        "aria-hidden": "true",
        style: { filter: glow },
      },
      // Trunk + harmonic branches
      React.createElement("path", {
        d: "M12 20v-7.5M12 13.5 6.5 8.5M12 13.5 17.5 8.5M12 11.5V5.8",
        fill: "none",
        stroke,
        strokeWidth: "1.85",
        strokeLinecap: "round",
        strokeLinejoin: "round",
      }),
      // Canopy nodes glowing yellow-cream
      React.createElement("circle", {
        cx: "12",
        cy: "4.6",
        r: "2.1",
        fill: nodeFill,
        stroke,
        strokeWidth: "1",
      }),
      React.createElement("circle", {
        cx: "5.5",
        cy: "7.6",
        r: "1.9",
        fill: nodeFill,
        stroke,
        strokeWidth: "1",
      }),
      React.createElement("circle", {
        cx: "18.5",
        cy: "7.6",
        r: "1.9",
        fill: nodeFill,
        stroke,
        strokeWidth: "1",
      }),
      // Root anchor bar
      React.createElement("path", {
        d: "M8.8 20h6.4",
        fill: "none",
        stroke: nodeFill,
        strokeWidth: "1.6",
        strokeLinecap: "round",
      }),
    );
  }
  return <Text style={{ color: "#fff3c4", fontSize: 13 }}>Ψ</Text>;
}

/** Stack-of-books glyph for the saved-sets library. */
function BookIndexIcon() {
  const stroke = ANALOG.bone;
  if (Platform.OS === "web") {
    return React.createElement(
      "svg",
      {
        viewBox: "0 0 24 24",
        width: 17,
        height: 17,
        fill: "none",
        stroke,
        strokeWidth: "1.6",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": "true",
        style: { filter: "drop-shadow(0 0 5px rgba(111,180,206,0.55))" },
      },
      // bottom book, widest
      React.createElement("rect", { x: "3", y: "15.5", width: "18", height: "4.6", rx: "1" }),
      React.createElement("path", { d: "M7.2 15.5v4.6" }),
      // middle book, offset right
      React.createElement("rect", { x: "4.6", y: "10.2", width: "15", height: "4.6", rx: "1" }),
      React.createElement("path", { d: "M8.8 10.2v4.6" }),
      // top book, shortest
      React.createElement("rect", { x: "6.4", y: "4.9", width: "12", height: "4.6", rx: "1" }),
      React.createElement("path", { d: "M10.6 4.9v4.6" }),
    );
  }
  return <Text style={{ color: stroke, fontSize: 13 }}>▤</Text>;
}

/** Floppy-disk save glyph. */
function SaveDiskIcon({ muted }: { muted: boolean }) {
  const stroke = muted ? ANALOG.inkMuted : ANALOG.bone;
  if (Platform.OS === "web") {
    return React.createElement(
      "svg",
      {
        viewBox: "0 0 24 24",
        width: 16,
        height: 16,
        fill: "none",
        stroke,
        strokeWidth: "1.6",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": "true",
        style: { filter: muted ? "none" : "drop-shadow(0 0 5px rgba(254,240,184,0.55))" },
      },
      React.createElement("path", { d: "M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" }),
      React.createElement("path", { d: "M17 21v-8H7v8" }),
      React.createElement("path", { d: "M7 3v5h8" }),
    );
  }
  return <Text style={{ color: stroke, fontSize: 13 }}>▣</Text>;
}

/**
 * Bottom action deck — one row for everything transport and file:
 * - left: bpm / tap-tempo, its metronome, the play-pause paddle
 * - right: library (stack of books), the glowing tree button, save (floppy)
 */
export function LoopsBar({
  loops,
  canSave,
  highlightTree = false,
  bpm,
  onSetBpm,
  metronomeOn,
  onToggleMetronome,
  running,
  paused,
  onTogglePlayPause,
  onOpenLibrary,
  onSave,
  onOpenChordTree,
}: LoopsBarProps) {
  const webTreeKeyGlow: ViewStyle | undefined =
    Platform.OS === "web"
      ? ({
          boxShadow: highlightTree
            ? "inset 0 1px 0 rgba(255,250,232,0.42), 0 0 14px rgba(255,228,132,0.45), 0 3px 8px rgba(0,0,0,0.6)"
            : "inset 0 1px 0 rgba(255,250,232,0.26), 0 0 9px rgba(255,228,140,0.24), 0 3px 7px rgba(0,0,0,0.55)",
        } as unknown as ViewStyle)
      : undefined;

  return (
    <View testID="bottom-action-bar" style={[styles.wrap, analogShellWebShadow]}>
      <MetalFaceplate washOpacity={0.16} />

      <View style={styles.row}>
        {/* Left cluster: tempo, its metronome, and the transport paddle */}
        <View style={styles.cluster}>
          <TempoControl bpm={bpm} onSetBpm={onSetBpm} />
          <MetronomeKey on={metronomeOn} onPress={onToggleMetronome} />
          <PlayPaddle running={running} paused={paused} onPress={onTogglePlayPause} />
        </View>

        {/* Right cluster: Library button (index & save sets of notations) */}
        <View style={styles.cluster}>
        <Pressable
          testID="library-button"
          accessibilityRole="button"
          accessibilityLabel={loops.length > 0 ? `library, ${loops.length} saved sets` : "library"}
          onPress={onOpenLibrary}
          style={({ pressed }) => [styles.iconKey, pressed && styles.pressed]}
        >
          <NeonTube
            color={ANALOG.neonIce}
            glow={ANALOG.neonIceGlow}
            width={16}
            height={2}
            active={loops.length > 0}
            style={styles.keyFilament}
          />
          <BookIndexIcon />
          {loops.length > 0 ? <Text style={styles.iconCount}>{loops.length}</Text> : null}
        </Pressable>

        {/* Bottom-middle: `trees` button opening the harmonic Chordtree window */}
        <Pressable
          testID="create-chordtree-button"
          accessibilityRole="button"
          accessibilityLabel="trees"
          onPress={onOpenChordTree}
          style={({ pressed }) => [
            styles.iconKey,
            styles.chordtreeKey,
            highlightTree && styles.chordtreeKeyEmphasized,
            analogKeyWebShadow,
            webTreeKeyGlow,
            pressed && styles.pressed,
          ]}
        >
          <NeonTube
            color="#fff4cc"
            glow="rgba(255,224,118,0.88)"
            width={22}
            height={2}
            active
            style={styles.keyFilament}
          />
          <GlowingTreeIcon emphasized={highlightTree} />
        </Pressable>

        {/* Bottom-right: quick save current set */}
        <Pressable
          testID="save-loop-button"
          accessibilityRole="button"
          accessibilityLabel="save loop"
          onPress={onSave}
          disabled={!canSave}
          style={({ pressed }) => [
            styles.iconKey,
            analogKeyWebShadow,
            !canSave && styles.keyDisabled,
            pressed && canSave && styles.pressed,
          ]}
        >
          <NeonTube
            color={ANALOG.neonButter}
            glow={ANALOG.neonButterGlow}
            width={14}
            height={2}
            active={canSave}
            style={styles.keyFilament}
          />
          <SaveDiskIcon muted={!canSave} />
        </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "relative",
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.metal2,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
    zIndex: 1,
  },
  cluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    flexShrink: 0,
  },
  iconKey: {
    position: "relative",
    height: 38,
    minWidth: 36,
    paddingHorizontal: 8,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: ANALOG.rimStrong,
    backgroundColor: ANALOG.keyMid,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    overflow: "hidden",
    flexShrink: 0,
  },
  iconCount: {
    color: ANALOG.inkSoft,
    fontSize: 9,
    fontFamily: font.mono,
    fontVariant: ["tabular-nums"],
    letterSpacing: 0.4,
    marginTop: 1,
  },
  chordtreeKey: {
    borderColor: "rgba(255,240,186,0.56)",
    backgroundColor: "#222524",
  },
  chordtreeKeyEmphasized: {
    borderColor: "rgba(255,246,208,0.86)",
  },
  keyFilament: {
    position: "absolute",
    top: 3,
  },
  keyDisabled: {
    borderColor: ANALOG.rim,
    opacity: 0.48,
  },
  scrollerWrap: {
    flex: 1,
  },
  scroller: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingRight: 4,
  },
  chip: {
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(254,240,184,0.22)",
    backgroundColor: ANALOG.well,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  chipSymbol: {
    color: ANALOG.bone,
    fontSize: 11,
    fontFamily: font.medium,
    letterSpacing: 0.4,
  },
  pressed: {
    opacity: 0.72,
  },
});
