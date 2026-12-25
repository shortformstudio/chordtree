import React from "react";
import {
  Platform,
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
import { font } from "@/constants/typography";
import { useElementSize } from "@/hooks/useElementSize";
import { useTrackDrag } from "@/hooks/useTrackDrag";

const KNOB = 26;

interface ViewSliderProps {
  /** 0 = grid, 1 = piano */
  value: number;
  onChange: (value: number) => void;
}

/**
 * Heavyweight analog crossfader between grid and piano views.
 * Recessed dark channel inside a machined metal collar, with pastel neon-tube
 * hairlines embedded in the metallic fader cap.
 */
export function ViewSlider({ value, onChange }: ViewSliderProps) {
  const { ref, size, onLayout } = useElementSize();
  useTrackDrag(ref, KNOB, onChange);

  const apply = (event: GestureResponderEvent): void => {
    if (size.width <= 0) return;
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
    const ratio = (x - KNOB / 2) / usable;
    onChange(Math.min(1, Math.max(0, ratio)));
  };

  const travel = Math.max(0, size.width - KNOB);
  const knobLeft = Math.max(0, Math.min(1, value)) * travel;

  const webCapGlow: ViewStyle | undefined =
    Platform.OS === "web"
      ? ({
          boxShadow:
            "inset 0 1px 1px rgba(242,239,233,0.22), 0 2px 6px rgba(0,0,0,0.75), 0 0 10px rgba(184,245,255,0.22)",
        } as unknown as ViewStyle)
      : undefined;

  return (
    <View style={[styles.collar, analogShellWebShadow]}>
      <MetalFaceplate washOpacity={0.14} />
      <View
        ref={ref}
        onLayout={onLayout}
        onStartShouldSetResponder={() => Platform.OS !== "web"}
        onMoveShouldSetResponder={() => Platform.OS !== "web"}
        onResponderGrant={apply}
        onResponderMove={apply}
        accessibilityRole="adjustable"
        accessibilityLabel="view between grid and piano"
        style={[styles.track, analogWellWebShadow]}
      >
        <View style={[styles.fill, { width: knobLeft + KNOB / 2 }]} />

        {Array.from({ length: 9 }, (_, i) => (
          <View
            key={`tick-${i}`}
            pointerEvents="none"
            style={[
              styles.tick,
              {
                left: KNOB / 2 + (travel * i) / 8,
                opacity: i % 4 === 0 ? 0.45 : 0.2,
              },
            ]}
          />
        ))}

        <Text
          pointerEvents="none"
          style={[styles.end, styles.left, { opacity: value < 0.28 ? 0 : 0.88 }]}
        >
          grid
        </Text>
        <Text
          pointerEvents="none"
          style={[styles.end, styles.right, { opacity: value > 0.72 ? 0 : 0.88 }]}
        >
          piano
        </Text>

        <View
          pointerEvents="none"
          style={[styles.knob, analogKeyWebShadow, webCapGlow, { left: knobLeft }]}
        >
          <NeonTube color={ANALOG.neonIce} glow={ANALOG.neonIceGlow} width={1.5} height={9} />
          <NeonTube color={ANALOG.neonMint} glow={ANALOG.neonMintGlow} width={1.5} height={13} />
          <NeonTube color={ANALOG.neonIce} glow={ANALOG.neonIceGlow} width={1.5} height={7} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  collar: {
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.metal2,
    padding: 3,
    overflow: "hidden",
  },
  track: {
    flex: 1,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
    overflow: "hidden",
    justifyContent: "center",
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: "rgba(184,245,255,0.07)",
    borderRightWidth: 1,
    borderColor: "rgba(184,245,255,0.22)",
  },
  tick: {
    position: "absolute",
    width: 1,
    height: 7,
    top: 4,
    backgroundColor: ANALOG.inkSoft,
  },
  end: {
    position: "absolute",
    color: ANALOG.inkSoft,
    fontFamily: font.mono,
    fontSize: 7.5,
    fontWeight: "700",
    letterSpacing: 1.1,
    textTransform: "lowercase",
  },
  left: { left: 10 },
  right: { right: 9 },
  knob: {
    position: "absolute",
    width: KNOB,
    height: KNOB,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 2.5,
    backgroundColor: ANALOG.keyMid,
    borderWidth: 1,
    borderColor: ANALOG.rimStrong,
  },
});
