import React from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { colors, KEY_BLACK_GRID, KEY_WHITE_GRID, mixColor } from "@/constants/colors";
import { useElementSize } from "@/hooks/useElementSize";
import { keyboardLayout, lerpBox } from "@/lib/music/keyboardLayout";

interface KeyboardProps {
  windowStart: number;
  /** 0 = grid rows, 1 = piano keys; driven by the view slider */
  morph: number;
  active: number[];
  onPressKey: (midi: number) => void;
  onReleaseKey: (midi: number) => void;
}

/**
 * The grid and the piano are one surface.
 * Pitch climbs the frame, so the morph thickens the naturals into full-width
 * keys and reduces the accidentals to short dark bars lifted to the right
 * edge. Pitch names sit outside the frame, so the keys carry no text.
 */
export function Keyboard({
  windowStart,
  morph,
  active,
  onPressKey,
  onReleaseKey,
}: KeyboardProps) {
  const { ref, size, onLayout } = useElementSize();

  const layout = keyboardLayout(windowStart, size.width, size.height);
  const activeSet = new Set(active);

  // naturals underneath, accidentals over them once they take the edge
  const ordered = [...layout].sort((a, b) => {
    return (a.black ? 1 : 0) - (b.black ? 1 : 0) || a.midi - b.midi;
  });

  return (
    <View ref={ref} style={styles.wrap} onLayout={onLayout}>
      {size.width > 0 &&
        ordered.map((key) => {
          const box = lerpBox(key, morph);
          const pressed = activeSet.has(key.midi);
          const fill = key.black
            ? mixColor(KEY_BLACK_GRID, colors.keyBlack, morph)
            : mixColor(KEY_WHITE_GRID, colors.keyWhite, morph);

          return (
            <View
              key={`key-${key.midi}`}
              pointerEvents="box-none"
              style={[
                styles.key,
                {
                  left: box.left,
                  top: box.top,
                  width: box.width,
                  height: box.height,
                  backgroundColor: fill,
                  borderColor: pressed ? colors.cyan : colors.keyEdge,
                  borderWidth: pressed ? 1.5 : StyleSheet.hairlineWidth,
                },
              ]}
            >
              <Pressable
                accessibilityLabel={`note ${key.midi}`}
                onPressIn={() => onPressKey(key.midi)}
                onPressOut={() => onReleaseKey(key.midi)}
                style={StyleSheet.absoluteFill}
              >
                <View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      borderRadius: 4,
                      backgroundColor: pressed
                        ? key.black
                          ? colors.keyBlackPressed
                          : colors.keyWhitePressed
                        : "transparent",
                    },
                  ]}
                />
              </Pressable>
            </View>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    overflow: "hidden",
    borderRadius: 24,
  },
  key: {
    position: "absolute",
    borderRadius: 4,
  },
});
