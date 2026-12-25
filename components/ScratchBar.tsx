import React from "react";
import { Platform, StyleSheet, View, type GestureResponderEvent, type ViewStyle } from "react-native";

import {
  ANALOG,
  analogShellWebShadow,
  analogWellWebShadow,
  MetalFaceplate,
  NeonTube,
} from "./AnalogHardware";
import { useElementSize } from "@/hooks/useElementSize";
import { usePointerDrag } from "@/hooks/useTrackDrag";
import { measurePlan } from "@/lib/music/staff";

interface ScratchBarProps {
  viewStart: number;
  visible: number;
  steps: number;
  resolution: number;
  onScrub: (viewStart: number) => void;
}

/**
 * Heavyweight analog timeline scrub rail above the grid.
 * Recessed dark channel inside a machined metal bezel, with a glowing pastel
 * warm-butter neon tube filament marking the active view envelope.
 */
export function ScratchBar({
  viewStart,
  visible,
  steps,
  resolution,
  onScrub,
}: ScratchBarProps) {
  const { ref, size, onLayout } = useElementSize();
  const safeSteps = Math.max(1, steps);
  const maxStart = Math.max(0, safeSteps - visible);

  const scrubAtClient = (clientX: number): void => {
    const node = ref.current as unknown as {
      getBoundingClientRect?: () => { left: number; width: number };
    } | null;
    const box = node?.getBoundingClientRect?.();
    if (!box || box.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    onScrub(Math.round(ratio * maxStart));
  };

  usePointerDrag(ref, scrubAtClient);

  const localX = (event: GestureResponderEvent): number | null => {
    const native = event.nativeEvent as unknown as {
      locationX?: number;
      clientX?: number;
      pageX?: number;
      changedTouches?: Array<{ pageX?: number }>;
    };
    if (typeof native.locationX === "number") return native.locationX;
    const node = ref.current as unknown as {
      getBoundingClientRect?: () => { left: number };
    } | null;
    const box = node?.getBoundingClientRect?.();
    if (!box) return null;
    if (typeof native.clientX === "number") return native.clientX - box.left;
    const touch =
      native.changedTouches && native.changedTouches.length > 0
        ? native.changedTouches[0]
        : null;
    const pageX = touch?.pageX ?? native.pageX;
    if (typeof pageX !== "number") return null;
    return pageX - (typeof window !== "undefined" ? window.scrollX : 0) - box.left;
  };

  const applyLocal = (event: GestureResponderEvent): void => {
    const x = localX(event);
    if (x === null || size.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, x / size.width));
    onScrub(Math.round(ratio * maxStart));
  };

  const trackW = size.width;
  const windowW = steps > 0 ? Math.min(trackW, Math.max(18, trackW * (visible / safeSteps))) : 0;
  const travel = Math.max(0, trackW - windowW);
  const thumbLeft =
    maxStart > 0 ? travel * (Math.min(maxStart, Math.max(0, viewStart)) / maxStart) : 0;

  const { barEvery } = measurePlan(resolution);
  const measureTicks: number[] = [];
  for (let bar = 0; bar < safeSteps; bar += barEvery) measureTicks.push(bar);

  const webThumbStyle: ViewStyle | undefined =
    Platform.OS === "web"
      ? ({
          backgroundImage: "linear-gradient(180deg, rgba(47,56,59,0.82), rgba(20,26,30,0.86))",
          boxShadow:
            "inset 0 1px 0 rgba(254,240,184,0.35), 0 0 10px rgba(250,214,105,0.20)",
        } as unknown as ViewStyle)
      : undefined;

  return (
    <View style={[styles.bezel, analogShellWebShadow]}>
      <MetalFaceplate washOpacity={0.14} />
      <View
        ref={ref}
        testID="scratch-bar"
        accessibilityRole="adjustable"
        accessibilityLabel="scratch bar — drag to navigate the timeline"
        onLayout={onLayout}
        onStartShouldSetResponder={() => Platform.OS !== "web"}
        onMoveShouldSetResponder={() => Platform.OS !== "web"}
        onResponderGrant={applyLocal}
        onResponderMove={applyLocal}
        style={[styles.track, analogWellWebShadow]}
      >
        {trackW > 0 &&
          measureTicks.map((bar) => (
            <View
              key={`tick-${bar}`}
              pointerEvents="none"
              style={[
                styles.tick,
                { left: Math.round((bar / safeSteps) * trackW) },
                bar === 0 && styles.tickFirst,
              ]}
            />
          ))}

        {trackW > 0 ? (
          <View
            pointerEvents="none"
            style={[styles.thumb, webThumbStyle, { left: thumbLeft, width: windowW }]}
          >
            <NeonTube
              color={ANALOG.neonButter}
              glow={ANALOG.neonButterGlow}
              width="86%"
              height={2}
              style={styles.thumbFilament}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bezel: {
    height: 26,
    marginBottom: 6,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.metal2,
    padding: 3,
    overflow: "hidden",
  },
  track: {
    flex: 1,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
    overflow: "hidden",
    justifyContent: "center",
  },
  tick: {
    position: "absolute",
    top: 3,
    bottom: 3,
    width: 1,
    backgroundColor: "#8be8ff",
    opacity: 0.35,
  },
  tickFirst: {
    opacity: 0.72,
  },
  thumb: {
    position: "absolute",
    top: 2,
    bottom: 2,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: "rgba(254,240,184,0.52)",
    backgroundColor: "rgba(42,50,53,0.78)",
    alignItems: "center",
    justifyContent: "center",
  },
  thumbFilament: {},
});
