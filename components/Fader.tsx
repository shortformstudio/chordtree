import React from "react";
import { StyleSheet, Text, View, type GestureResponderEvent } from "react-native";

import { colors } from "@/constants/colors";
import { font } from "@/constants/typography";
import { useElementSize } from "@/hooks/useElementSize";
import { useTrackDrag } from "@/hooks/useTrackDrag";

const KNOB = 18;

interface FaderProps {
  /** 0..1 */
  value: number;
  onChange: (value: number) => void;
  /** right-hand caption, usually a percentage */
  caption?: string;
  label?: string;
  width?: number;
  disabled?: boolean;
}

/**
 * A compact analog fader for the desk.
 * Tapping anywhere on the rail jumps the knob there; dragging carries it.
 */
export function Fader({
  value,
  onChange,
  caption,
  label,
  width = 132,
  disabled = false,
}: FaderProps) {
  const { ref, size, onLayout } = useElementSize();
  useTrackDrag(ref, KNOB, (ratio) => {
    if (!disabled) onChange(ratio);
  });

  const apply = (event: GestureResponderEvent): void => {
    if (disabled || size.width <= 0) return;
    const native = event.nativeEvent as unknown as {
      locationX?: number;
      clientX?: number;
    };

    let x: number | null = null;
    if (typeof native.locationX === "number") {
      x = native.locationX;
    } else if (typeof native.clientX === "number") {
      const node = ref.current as unknown as {
        getBoundingClientRect?: () => { left: number };
      } | null;
      const box = node?.getBoundingClientRect?.();
      if (box) x = native.clientX - box.left;
    }
    if (x === null || !Number.isFinite(x)) return;

    const usable = Math.max(1, size.width - KNOB);
    onChange(Math.min(1, Math.max(0, (x - KNOB / 2) / usable)));
  };

  const travel = Math.max(0, size.width - KNOB);
  const knobLeft = Math.min(1, Math.max(0, value)) * travel;
  const tone = disabled ? colors.textFaint : colors.cyan;

  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View
        ref={ref}
        onLayout={onLayout}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={apply}
        onResponderMove={apply}
        accessibilityRole="adjustable"
        accessibilityLabel={label ?? "fader"}
        style={[styles.rail, { width }, disabled ? styles.railOff : null]}
      >
        <View pointerEvents="none" style={[styles.fill, { width: knobLeft + KNOB / 2, opacity: disabled ? 0.3 : 1 }]} />
        <View pointerEvents="none" style={[styles.knob, { left: knobLeft, borderColor: tone }]} />
      </View>
      {caption ? <Text style={[styles.caption, { color: tone }]}>{caption}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  label: {
    color: colors.textFaint,
    fontSize: 8,
    fontFamily: font.light,
    letterSpacing: 1.6,
    textTransform: "lowercase",
  },
  rail: {
    height: 28,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.shellAlt,
    justifyContent: "center",
  },
  railOff: {
    opacity: 0.6,
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 14,
    backgroundColor: "rgba(34,211,238,0.16)",
  },
  knob: {
    position: "absolute",
    width: KNOB,
    height: KNOB,
    borderRadius: 9,
    backgroundColor: colors.background,
    borderWidth: 1.5,
    shadowColor: colors.cyan,
    shadowOpacity: 0.5,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 2,
  },
  caption: {
    fontSize: 10,
    fontFamily: font.mono,
    letterSpacing: 0.8,
    minWidth: 34,
    textAlign: "right",
  },
});
