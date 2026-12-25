import React, { useEffect, useRef, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  type GestureResponderEvent,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";

import {
  ANALOG,
  analogShellWebShadow,
  analogWellWebShadow,
  MetalFaceplate,
  NeonTube,
} from "./AnalogHardware";
import { font, weight } from "@/constants/typography";
import { clampBpm } from "@/lib/music/sequencer";

interface TempoControlProps {
  bpm: number;
  onSetBpm: (bpm: number) => void;
}

const WHEEL_PX_PER_BPM = 3;
const WHEEL_ROW_PX = 15;
const WHEEL_ROWS = 11;

function pageYOf(event: GestureResponderEvent): number {
  const native = event.nativeEvent as { pageY?: number; locationY?: number };
  if (typeof native.pageY === "number" && Number.isFinite(native.pageY)) return native.pageY;
  if (typeof native.locationY === "number" && Number.isFinite(native.locationY)) return native.locationY;
  return 0;
}

/**
 * Long-press selector wheel: dragging a finger up or down tunes the tempo at
 * 3 px per bpm, so a slow drag walks the number one step at a time. The strip
 * under the finger scrolls with the fractional remainder for a continuous feel.
 */
function BpmWheel({
  bpm,
  onSetBpm,
  onClose,
}: {
  bpm: number;
  onSetBpm: (value: number) => void;
  onClose: () => void;
}) {
  const liveRef = useRef({ bpm, onSetBpm });
  liveRef.current = { bpm, onSetBpm };
  const dragRef = useRef<{ anchorY: number; anchorBpm: number } | null>(null);
  const [fraction, setFraction] = useState(0);

  const grant = (event: GestureResponderEvent): void => {
    dragRef.current = { anchorY: pageYOf(event), anchorBpm: liveRef.current.bpm };
    setFraction(0);
  };

  const move = (event: GestureResponderEvent): void => {
    const drag = dragRef.current;
    if (!drag) return;
    const travelled = drag.anchorY - pageYOf(event);
    const target = drag.anchorBpm + travelled / WHEEL_PX_PER_BPM;
    const clamped = clampBpm(target);
    liveRef.current.onSetBpm(clamped);
    setFraction(Math.max(-0.5, Math.min(0.5, target - Math.round(target))));
  };

  const release = (): void => {
    dragRef.current = null;
    setFraction(0);
  };

  const rows = Array.from({ length: WHEEL_ROWS }, (_, index) => {
    const offset = index - Math.floor(WHEEL_ROWS / 2);
    return clampBpm(bpm + offset);
  });
  const stripOffset = -fraction * WHEEL_ROW_PX;

  const webTabular: TextStyle | undefined =
    Platform.OS === "web"
      ? ({ fontVariantNumeric: "tabular-nums" } as unknown as TextStyle)
      : undefined;

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
        <Pressable
          testID="bpm-wheel-backdrop"
          accessibilityLabel="close tempo wheel"
          onPress={onClose}
          style={styles.backdrop}
        >
          {/* a plain View owns the responder: Pressable supplies its own and
              would swallow the drag handlers */}
          <View
            testID="bpm-wheel"
            accessibilityRole="adjustable"
            accessibilityLabel={`tempo wheel at ${bpm} bpm — drag up or down to tune`}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={grant}
            onResponderMove={move}
            onResponderRelease={release}
            onResponderTerminate={release}
            style={styles.wheelPanel}
          >
          <MetalFaceplate washOpacity={0.2} />
          <NeonTube
            color={ANALOG.neonIce}
            glow={ANALOG.neonIceGlow}
            width={26}
            height={2}
            active
            style={styles.wheelFilament}
          />

          <Text numberOfLines={1} style={[styles.wheelReadout, webTabular]}>
            {bpm}
          </Text>
          <Text numberOfLines={1} style={styles.wheelUnit}>
            bpm
          </Text>

          <View style={styles.wheelWell}>
            <View style={styles.wheelCenterMark} />
            <View style={[styles.wheelStrip, { transform: [{ translateY: stripOffset }] }]}>
              {rows.map((value, index) => (
                <Text
                  key={`wheel-row-${index}-${value}`}
                  style={[
                    styles.wheelRow,
                    value === bpm && styles.wheelRowActive,
                    Math.abs(index - Math.floor(WHEEL_ROWS / 2)) > 4 && styles.wheelRowFar,
                  ]}
                >
                  {value}
                </Text>
              ))}
            </View>
          </View>

          <Text numberOfLines={1} style={styles.wheelHint}>
            drag to tune · tap out to close
          </Text>
          </View>
      </Pressable>
    </Modal>
  );
}

/**
 * Tempo module, top left: the BPM readout is now the tap-tempo key as well —
 * quick taps set the tempo from their intervals, a long press opens the drag
 * wheel for precise tuning.
 */
export function TempoControl({ bpm, onSetBpm }: TempoControlProps) {
  const tapsRef = useRef<number[]>([]);
  const [wheelOpen, setWheelOpen] = useState(false);

  const tapTempo = (): void => {
    const now = Date.now();
    const prev = tapsRef.current;
    const last = prev[prev.length - 1];
    if (last !== undefined && now - last < 180) return;
    const taps =
      last !== undefined && now - last > 2500
        ? [now]
        : [...prev.filter((t) => now - t < 4000).slice(-7), now];
    tapsRef.current = taps;
    if (taps.length < 2) return;
    const intervals: number[] = [];
    for (let i = 1; i < taps.length; i += 1) {
      const dt = taps[i] - taps[i - 1];
      if (dt >= 180 && dt <= 2500) intervals.push(dt);
    }
    if (intervals.length === 0) return;
    intervals.sort((a, b) => a - b);
    const median = intervals[Math.floor(intervals.length / 2)];
    if (median > 0) onSetBpm(clampBpm(60000 / median));
  };

  const webTabular: TextStyle | undefined =
    Platform.OS === "web"
      ? ({ fontVariantNumeric: "tabular-nums" } as unknown as TextStyle)
      : undefined;

  const webScrubCursor: ViewStyle | undefined =
    Platform.OS === "web"
      ? ({ cursor: "ns-resize", touchAction: "none" } as unknown as ViewStyle)
      : undefined;

  // desktop wheel still nudges the tempo one step at a time
  const boxRef = useRef<React.ComponentRef<typeof View>>(null);
  const liveRef = useRef({ bpm, onSetBpm });
  liveRef.current = { bpm, onSetBpm };
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const node = boxRef.current as unknown as {
      addEventListener?: (type: string, handler: (event: Event) => void) => void;
      removeEventListener?: (type: string, handler: (event: Event) => void) => void;
    } | null;
    if (!node?.addEventListener) return;
    const wheel = (event: Event): void => {
      const wheelEvent = event as WheelEvent;
      wheelEvent.preventDefault();
      const delta = -Math.sign(wheelEvent.deltaY);
      if (delta !== 0) liveRef.current.onSetBpm(clampBpm(liveRef.current.bpm + delta));
    };
    node.addEventListener("wheel", wheel);
    return () => node.removeEventListener?.("wheel", wheel);
  }, []);

  return (
    <View style={styles.row}>
      <Pressable
        ref={boxRef}
        testID="bpm-bento"
        accessibilityRole="button"
        accessibilityLabel={`bpm ${bpm} — tap to set the tempo, hold to open the tempo wheel`}
        onPress={tapTempo}
        onLongPress={() => setWheelOpen(true)}
        delayLongPress={320}
        style={({ pressed }) => [
          styles.tempoShell,
          analogShellWebShadow,
          webScrubCursor,
          pressed && styles.pressed,
        ]}
      >
        <MetalFaceplate washOpacity={0.18} />
        <NeonTube
          color={ANALOG.neonIce}
          glow={ANALOG.neonIceGlow}
          width={18}
          height={2}
          style={styles.topFilament}
        />
        <View style={[styles.tempoWell, analogWellWebShadow]}>
          <Text numberOfLines={1} style={[styles.bpmDigits, webTabular]}>
            {bpm}
          </Text>
          <Text numberOfLines={1} style={styles.bpmUnit}>
            bpm
          </Text>
        </View>
        <Text numberOfLines={1} style={styles.tapHint}>
          tap
        </Text>
      </Pressable>

      {wheelOpen ? (
        <BpmWheel bpm={bpm} onSetBpm={onSetBpm} onClose={() => setWheelOpen(false)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 0,
    gap: 5,
  },
  tempoShell: {
    width: 82,
    height: 40,
    flexShrink: 0,
    flexGrow: 0,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.metal2,
    overflow: "hidden",
    paddingHorizontal: 5,
    paddingTop: 5,
    paddingBottom: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  topFilament: {
    position: "absolute",
    top: 2,
  },
  tempoWell: {
    width: "100%",
    flex: 1,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "center",
    paddingHorizontal: 4,
    gap: 3,
  },
  bpmDigits: {
    width: 38,
    textAlign: "right",
    color: "#f5f3ed",
    fontSize: 18,
    lineHeight: 21,
    fontFamily: font.thin,
    fontWeight: weight.thin,
    fontVariant: ["tabular-nums"],
    letterSpacing: 0.4,
    textShadowColor: ANALOG.neonIceGlow,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 7,
  },
  bpmUnit: {
    width: 23,
    color: ANALOG.inkSoft,
    fontSize: 8,
    letterSpacing: 0.9,
    fontFamily: font.mono,
    textTransform: "lowercase",
  },
  tapHint: {
    position: "absolute",
    bottom: 1,
    color: "rgba(158,195,199,0.5)",
    fontSize: 6.5,
    letterSpacing: 1.2,
    fontFamily: font.mono,
    textTransform: "lowercase",
  },
  pressed: {
    opacity: 0.72,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(5,9,15,0.62)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  wheelPanel: {
    width: 208,
    height: 268,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ANALOG.rimStrong,
    backgroundColor: ANALOG.metal2,
    alignItems: "center",
    paddingTop: 14,
    paddingBottom: 12,
    paddingHorizontal: 14,
    overflow: "hidden",
  },
  wheelFilament: {
    position: "absolute",
    top: 4,
  },
  wheelReadout: {
    color: "#f5f3ed",
    fontSize: 40,
    lineHeight: 44,
    fontFamily: font.thin,
    fontWeight: weight.thin,
    fontVariant: ["tabular-nums"],
    letterSpacing: 1,
    textShadowColor: ANALOG.neonIceGlow,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 12,
  },
  wheelUnit: {
    color: ANALOG.inkSoft,
    fontSize: 9,
    letterSpacing: 2,
    fontFamily: font.mono,
    textTransform: "lowercase",
    marginBottom: 8,
  },
  wheelWell: {
    width: "100%",
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  wheelCenterMark: {
    position: "absolute",
    left: 8,
    right: 8,
    top: "50%",
    height: WHEEL_ROW_PX,
    marginTop: -WHEEL_ROW_PX / 2,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: "rgba(184,245,255,0.55)",
    backgroundColor: "rgba(111,180,206,0.14)",
  },
  wheelStrip: {
    alignItems: "center",
    justifyContent: "center",
  },
  wheelRow: {
    height: WHEEL_ROW_PX,
    lineHeight: WHEEL_ROW_PX,
    color: "rgba(196,245,255,0.5)",
    fontSize: 12,
    fontFamily: font.mono,
    fontVariant: ["tabular-nums"],
    letterSpacing: 1,
  },
  wheelRowActive: {
    color: "#f5f3ed",
    fontSize: 14,
    textShadowColor: ANALOG.neonIceGlow,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  wheelRowFar: {
    opacity: 0.4,
  },
  wheelHint: {
    marginTop: 8,
    color: ANALOG.inkSoft,
    fontSize: 8.5,
    letterSpacing: 0.8,
    fontFamily: font.mono,
    textTransform: "lowercase",
  },
});
