import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/constants/colors";
import { font, tracking } from "@/constants/typography";
import { INSTRUMENTS, type Instrument } from "@/lib/audio/synth";
import { Fader } from "./Fader";

interface SoundBarProps {
  instrument: Instrument;
  reverb: number;
  reverbOn: boolean;
  canClear: boolean;
  onInstrumentChange: (instrument: Instrument) => void;
  onReverbChange: (amount: number) => void;
  onToggleReverb: () => void;
  onClear: () => void;
}

/** The desk row: voice, reverb, and the wipe. */
export function SoundBar({
  instrument,
  reverb,
  reverbOn,
  canClear,
  onInstrumentChange,
  onReverbChange,
  onToggleReverb,
  onClear,
}: SoundBarProps) {
  const percent = Math.round(reverb * 100);

  return (
    <View style={styles.row}>
      <View style={styles.voices}>
        {INSTRUMENTS.map((voice) => {
          const active = voice.id === instrument;
          return (
            <Pressable
              key={voice.id}
              accessibilityRole="button"
              accessibilityLabel={`${voice.label} voice`}
              onPress={() => onInstrumentChange(voice.id)}
              style={({ pressed }) => [
                styles.pill,
                active && styles.pillActive,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {voice.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.reverb}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="reverb on or off"
          onPress={onToggleReverb}
          style={({ pressed }) => [
            styles.knob,
            reverbOn && styles.knobOn,
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.knobText, reverbOn && styles.knobTextOn]}>rev</Text>
        </Pressable>
        <Fader
          value={reverb}
          onChange={onReverbChange}
          caption={`${percent}%`}
          width={118}
          disabled={!reverbOn}
        />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="clear the loop"
        disabled={!canClear}
        onPress={onClear}
        style={({ pressed }) => [
          styles.clear,
          !canClear && styles.clearOff,
          pressed && canClear && styles.pressed,
        ]}
      >
        <Text style={[styles.clearText, !canClear && styles.clearTextOff]}>clear</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 4,
    flexWrap: "wrap",
  },
  voices: {
    flexDirection: "row",
    gap: 6,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.shellAlt,
  },
  pillActive: {
    borderColor: colors.cyanEdge,
    backgroundColor: colors.cyanSoft,
  },
  pillText: {
    color: colors.textFaint,
    fontSize: 11,
    letterSpacing: tracking.normal,
    fontFamily: font.light,
  },
  pillTextActive: {
    color: colors.text,
    fontFamily: font.medium,
    letterSpacing: tracking.normal,
  },
  reverb: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  knob: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.shellAlt,
  },
  knobOn: {
    borderColor: colors.cyan,
    backgroundColor: colors.cyanSoft,
  },
  knobText: {
    color: colors.textFaint,
    fontSize: 9,
    fontFamily: font.light,
    letterSpacing: 0.8,
  },
  knobTextOn: {
    color: colors.cyan,
    fontFamily: font.medium,
  },
  clear: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    backgroundColor: colors.shellAlt,
  },
  clearOff: {
    opacity: 0.4,
  },
  clearText: {
    color: colors.textSoft,
    fontSize: 11,
    letterSpacing: tracking.wide,
    fontFamily: font.light,
    textTransform: "lowercase",
  },
  clearTextOff: {
    color: colors.textFaint,
  },
  pressed: {
    opacity: 0.6,
  },
});
