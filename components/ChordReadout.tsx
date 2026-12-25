import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { font, tracking } from "@/constants/typography";
import type { ChordResult } from "@/lib/music/chords";
import { noteLabel } from "@/lib/music/pitch";
import type { PatternNote } from "@/lib/music/sequencer";
import type { MicState } from "@/hooks/useMicChord";

interface ChordReadoutProps {
  chord: ChordResult | null;
  micOn: boolean;
  micState: MicState;
  micLevel: number;
  selected: PatternNote[];
  onToggleMic: () => void;
  onNudgeLength: (delta: number) => void;
  onDeleteSelected: () => void;
}

/** one note names itself; a gathered group counts itself. */
function selectionLabel(selected: PatternNote[]): string {
  if (selected.length === 0) return "— · —";
  if (selected.length === 1) return noteLabel(selected[0].pitch);
  return `${selected.length} notes`;
}

/** the length stepper reads one number, or a dash while they differ. */
function lengthLabel(selected: PatternNote[]): number | string {
  if (selected.length === 0) return 1;
  const first = selected[0].length;
  return selected.every((note) => note.length === first) ? first : "–";
}

const micCaption: Record<MicState, string> = {
  idle: "listen",
  requesting: "asking",
  listening: "hearing",
  denied: "blocked",
  unsupported: "dev build",
};

export function ChordReadout({
  chord,
  micOn,
  micState,
  micLevel,
  selected,
  onToggleMic,
  onNudgeLength,
  onDeleteSelected,
}: ChordReadoutProps) {
  return (
    <View style={styles.wrap}>
      <View style={styles.identity}>
        <Text style={styles.symbol} numberOfLines={1}>
          {chord ? chord.symbol : "—"}
        </Text>
        <Text style={styles.name} numberOfLines={1}>
          {chord ? chord.name : "tap the staff to place a note"}
        </Text>
      </View>

      <View style={styles.tones}>
        {chord
          ? chord.tones.map((tone, index) => (
              <View key={`${tone}-${index}`} style={styles.tone}>
                <Text style={styles.toneText}>{tone}</Text>
              </View>
            ))
          : null}
      </View>

      {/* always laid out — selecting a note must not shove the panel around */}
      <View
        style={[styles.selection, selected.length === 0 && styles.selectionHidden]}
      >
        <Text testID="selection-label" style={styles.selectionLabel}>
          {selectionLabel(selected)}
        </Text>
        <View style={styles.selectionSteps}>
          <Pressable
            accessibilityLabel="shorter"
            onPress={() => onNudgeLength(-1)}
            disabled={selected.length === 0}
            style={({ pressed }) => [
              styles.lengthButton,
              selected.length === 0 && styles.controlIdle,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.lengthGlyph}>−</Text>
          </Pressable>
          <Text style={styles.lengthValue}>{lengthLabel(selected)}</Text>
          <Pressable
            accessibilityLabel="longer"
            onPress={() => onNudgeLength(1)}
            disabled={selected.length === 0}
            style={({ pressed }) => [
              styles.lengthButton,
              selected.length === 0 && styles.controlIdle,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.lengthGlyph}>+</Text>
          </Pressable>
        </View>
        <Pressable
          accessibilityLabel="remove note"
          onPress={onDeleteSelected}
          disabled={selected.length === 0}
          style={({ pressed }) => [
            styles.lengthButton,
            selected.length === 0 && styles.controlIdle,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.lengthGlyph}>✕</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityLabel="listen to the room"
        accessibilityRole="button"
        onPress={onToggleMic}
        style={({ pressed }) => [
          styles.mic,
          micOn && styles.micActive,
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.micBars}>
          {[0.35, 0.7, 1, 0.55].map((factor, index) => (
            <View
              key={index}
              style={[
                styles.micBar,
                {
                  height: 4 + Math.round(14 * factor * (micOn ? micLevel : 0.18)),
                  backgroundColor: micOn ? colors.cyan : colors.textFaint,
                },
              ]}
            />
          ))}
        </View>
        <Text style={[styles.micCaption, micOn && styles.micCaptionActive]}>
          {micOn ? micCaption[micState] : "mic"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 14,
    backgroundColor: colors.shell,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: 24,
  },
  identity: {
    minWidth: 96,
  },
  symbol: {
    color: colors.text,
    fontSize: 40,
    lineHeight: 44,
    fontFamily: font.thin,
    letterSpacing: tracking.normal,
  },
  name: {
    color: colors.textFaint,
    fontSize: 10,
    fontFamily: font.light,
    letterSpacing: tracking.wide,
    textTransform: "lowercase",
    marginTop: 2,
  },
  tones: {
    flex: 1,
    height: 30,
    flexDirection: "row",
    flexWrap: "nowrap",
    alignItems: "center",
    overflow: "hidden",
    gap: 6,
  },
  tone: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.cyanSoft,
  },
  toneText: {
    color: colors.text,
    fontSize: 11,
    fontFamily: font.mono,
    letterSpacing: 0.6,
  },
  selection: {
    height: 44,
    width: 196,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.cyanEdge,
  },
  selectionHidden: {
    opacity: 0.35,
    borderColor: colors.border,
    borderStyle: "dashed",
  },
  controlIdle: {
    opacity: 0.5,
  },
  selectionLabel: {
    color: colors.cyan,
    fontSize: 11,
    fontFamily: font.mono,
    minWidth: 52,
    textAlign: "center",
  },
  selectionSteps: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  lengthButton: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  lengthGlyph: {
    color: colors.textSoft,
    fontSize: 12,
  },
  lengthValue: {
    color: colors.text,
    fontSize: 12,
    fontFamily: font.mono,
    minWidth: 14,
    textAlign: "center",
  },
  mic: {
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    width: 58,
    height: 58,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.shellAlt,
  },
  micActive: {
    borderColor: colors.cyan,
    backgroundColor: colors.cyanSoft,
  },
  micBars: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 2,
    height: 18,
  },
  micBar: {
    width: 3,
    borderRadius: 2,
  },
  micCaption: {
    color: colors.textFaint,
    fontSize: 8,
    letterSpacing: 1.4,
    textTransform: "lowercase",
    fontFamily: font.light,
  },
  micCaptionActive: {
    color: colors.cyan,
  },
  pressed: {
    opacity: 0.6,
  },
});
