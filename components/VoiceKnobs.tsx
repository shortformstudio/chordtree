import { LinearGradient } from "expo-linear-gradient";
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
import {
  ATTACK_STEPS,
  attackLabel,
  DELAY_STEPS,
  delayLabel,
  quantiseAttack,
  quantiseDelay,
} from "@/lib/audio/synth";

const DIAL_SIZE = 38; // +20% on the 32px original
const ARC_INSET = 4.2;
const CAP_INSET = 6.6;
const CIRCUMFERENCE = 2 * Math.PI * 44;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.min(1, Math.max(0, v));
}

function KnobGlyph({
  kind,
  color,
  glow,
}: {
  kind: "down" | "right" | "volume";
  color: string;
  glow: string;
}) {
  if (Platform.OS === "web") {
    if (kind === "volume") {
      return React.createElement(
        "svg",
        {
          viewBox: "0 0 24 24",
          width: 12.5,
          height: 12.5,
          "aria-hidden": "true",
          style: { filter: `drop-shadow(0 0 4px ${glow})` },
        },
        React.createElement("path", {
          d: "M5 9.5h3.2L13 5.8v12.4l-4.8-3.7H5z",
          fill: "rgba(254,240,184,0.18)",
          stroke: color,
          strokeWidth: "1.85",
          strokeLinejoin: "round",
        }),
        React.createElement("path", {
          d: "M16.2 8.8a4.8 4.8 0 0 1 0 6.4M18.8 6.6a8 8 0 0 1 0 10.8",
          fill: "none",
          stroke: color,
          strokeWidth: "1.7",
          strokeLinecap: "round",
        }),
      );
    }

    return React.createElement(
      "svg",
      {
        viewBox: "0 0 24 24",
        width: 12.5,
        height: 12.5,
        "aria-hidden": "true",
        style: { filter: `drop-shadow(0 0 4px ${glow})` },
      },
      kind === "down"
        ? React.createElement("path", {
            d: "M12 5.5v12M7.5 13.2 12 18l4.5-4.8",
            fill: "none",
            stroke: color,
            strokeWidth: "2.1",
            strokeLinecap: "round",
            strokeLinejoin: "round",
          })
        : React.createElement("path", {
            d: "M5.5 12h12M13.2 7.5 18 12l-4.8 4.5",
            fill: "none",
            stroke: color,
            strokeWidth: "2.1",
            strokeLinecap: "round",
            strokeLinejoin: "round",
          }),
    );
  }
  return (
    <Text
      style={{
        color,
        fontSize: 10.5,
        textShadowColor: glow,
        textShadowRadius: 5,
        textShadowOffset: { width: 0, height: 0 },
      }}
    >
      {kind === "down" ? "↓" : kind === "right" ? "→" : "◈"}
    </Text>
  );
}

interface MiniRotaryDialProps {
  id: "attack" | "delay" | "volume";
  glyph: "down" | "right" | "volume";
  a11yName: string;
  value: number;
  nowNumeric: number;
  readout: string;
  maxNumeric: number;
  detentCount: number;
  chipColor: string;
  chipGlow: string;
  onChange: (next: number) => void;
}

function MiniRotaryDial({
  id,
  glyph,
  a11yName,
  value,
  nowNumeric,
  readout,
  maxNumeric,
  detentCount,
  chipColor,
  chipGlow,
  onChange,
}: MiniRotaryDialProps) {
  const dialRef = useRef<React.ComponentRef<typeof View>>(null);
  const pct = clamp01(value);
  const angleDeg = -135 + pct * 270;
  const stepSize = 1 / Math.max(1, detentCount - 1);

  const liveRef = useRef({ pct, stepSize, onChange });
  liveRef.current = { pct, stepSize, onChange };

  const nativeDragRef = useRef<{ y: number; startVal: number; moved: boolean } | null>(null);

  const commit = (next: number): void => {
    liveRef.current.onChange(clamp01(next));
  };

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const node = dialRef.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;

    let drag: {
      pointerId: number;
      y: number;
      v: number;
      moved: boolean;
      localY: number;
    } | null = null;

    const onPointerDown = (e: PointerEvent): void => {
      if (drag !== null) return;
      e.preventDefault();
      const rect = node.getBoundingClientRect();
      drag = {
        pointerId: e.pointerId,
        y: e.clientY,
        v: liveRef.current.pct,
        moved: false,
        localY: e.clientY - rect.top,
      };
    };

    const onPointerMove = (e: PointerEvent): void => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const dy = drag.y - e.clientY;
      if (!drag.moved && Math.abs(dy) < 3) return;
      drag.moved = true;
      const scale = (e.shiftKey ? 0.15 : 1) / 120;
      commit(drag.v + dy * scale);
    };

    const onPointerUp = (e: PointerEvent): void => {
      if (!drag || e.pointerId !== drag.pointerId) return;
      const finished = drag;
      drag = null;
      if (!finished.moved) {
        const delta =
          finished.localY < DIAL_SIZE / 2
            ? liveRef.current.stepSize
            : -liveRef.current.stepSize;
        commit(finished.v + delta);
      }
    };

    const onBlur = (): void => {
      drag = null;
    };

    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const delta = -Math.sign(e.deltaY) * 0.05;
      commit(liveRef.current.pct + delta);
    };

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "ArrowUp" || e.key === "ArrowRight") {
        e.preventDefault();
        commit(liveRef.current.pct + liveRef.current.stepSize);
      } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
        e.preventDefault();
        commit(liveRef.current.pct - liveRef.current.stepSize);
      } else if (e.key === "Home") {
        e.preventDefault();
        commit(0);
      } else if (e.key === "End") {
        e.preventDefault();
        commit(1);
      }
    };

    node.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("blur", onBlur);
    node.addEventListener("wheel", onWheel, { passive: false });
    node.addEventListener("keydown", onKeyDown);

    return () => {
      node.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("blur", onBlur);
      node.removeEventListener("wheel", onWheel);
      node.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const handleGrant = (e: GestureResponderEvent): void => {
    if (Platform.OS === "web") return;
    nativeDragRef.current = { y: e.nativeEvent.pageY, startVal: pct, moved: false };
  };

  const handleMove = (e: GestureResponderEvent): void => {
    if (Platform.OS === "web") return;
    const drag = nativeDragRef.current;
    if (!drag) return;
    const dy = drag.y - e.nativeEvent.pageY;
    if (!drag.moved && Math.abs(dy) < 3) return;
    drag.moved = true;
    commit(drag.startVal + dy / 120);
  };

  const handleRelease = (e: GestureResponderEvent): void => {
    if (Platform.OS === "web") return;
    const drag = nativeDragRef.current;
    nativeDragRef.current = null;
    if (!drag) return;
    if (!drag.moved) {
      const localY = e.nativeEvent.locationY ?? 0;
      commit(drag.startVal + (localY < DIAL_SIZE / 2 ? stepSize : -stepSize));
    }
  };

  const webDialStyle =
    Platform.OS === "web"
      ? ({
          cursor: "ns-resize",
          touchAction: "none",
          outlineColor: ANALOG.neonIce,
          outlineWidth: 1,
          backgroundImage:
            "radial-gradient(circle at 35% 28%, #3a4547, #21292c 56%, #0c111a 82%)",
          boxShadow:
            "0 2px 6px rgba(0,0,0,0.75), inset 0 1px 2px rgba(242,239,233,0.22), inset 0 -2px 4px rgba(0,0,0,0.82)",
        } as unknown as ViewStyle)
      : undefined;

  const webAriaProps =
    Platform.OS === "web"
      ? ({
          tabIndex: 0,
          "aria-valuemin": 0,
          "aria-valuemax": maxNumeric,
          "aria-valuenow": nowNumeric,
          "aria-valuetext": readout,
        } as Record<string, unknown>)
      : {};

  const arcLength = pct * 0.75 * CIRCUMFERENCE;

  return (
    <View style={styles.knobUnit}>
      <View style={styles.dialOuter}>
        {Platform.OS === "web" ? (
          <View pointerEvents="none" style={styles.svgWrap}>
            {React.createElement(
              "svg",
              {
                viewBox: "0 0 100 100",
                width: "100%",
                height: "100%",
                "aria-hidden": "true",
                style: { transform: "rotate(-135deg)", overflow: "visible" },
              },
              React.createElement("circle", {
                cx: "50",
                cy: "50",
                r: "44",
                fill: "none",
                stroke: "#0e3b6e",
                strokeWidth: "6",
              }),
              React.createElement("circle", {
                cx: "50",
                cy: "50",
                r: "44",
                fill: "none",
                stroke: chipColor,
                strokeWidth: "6",
                strokeLinecap: "round",
                strokeDasharray: `${arcLength} ${CIRCUMFERENCE}`,
                style: { filter: `drop-shadow(0 0 5px ${chipColor})` },
              }),
            )}
          </View>
        ) : null}

        <View
          ref={dialRef}
          testID={`knob-${id}`}
          accessibilityRole="adjustable"
          accessibilityLabel={a11yName}
          accessibilityValue={{ min: 0, max: maxNumeric, now: nowNumeric, text: readout }}
          onStartShouldSetResponder={() => Platform.OS !== "web"}
          onMoveShouldSetResponder={() => Platform.OS !== "web"}
          onResponderGrant={handleGrant}
          onResponderMove={handleMove}
          onResponderRelease={handleRelease}
          onResponderTerminate={handleRelease}
          style={[styles.dial, webDialStyle]}
          {...webAriaProps}
        >
          {Platform.OS !== "web" ? (
            <LinearGradient
              pointerEvents="none"
              colors={["#384344", "#232b2e", "#0e1420"]}
              start={{ x: 0.3, y: 0.2 }}
              end={{ x: 0.85, y: 0.9 }}
              style={StyleSheet.absoluteFill}
            />
          ) : null}

          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { transform: [{ rotate: `${angleDeg}deg` }] },
            ]}
          >
            <View
              style={[
                styles.needle,
                { backgroundColor: chipColor, shadowColor: chipColor },
              ]}
            />
          </View>

          <View pointerEvents="none" style={styles.cap}>
            <KnobGlyph kind={glyph} color={chipColor} glow={chipGlow} />
          </View>
        </View>
      </View>
    </View>
  );
}

export function FullTimelineIcon({ active }: { active: boolean }) {
  const stroke = active ? ANALOG.neonIce : "#d8eaee";
  const glow = active ? ANALOG.neonIceGlow : "rgba(196,245,255,0.4)";
  if (Platform.OS === "web") {
    return React.createElement(
      "svg",
      {
        viewBox: "0 0 24 24",
        width: 18,
        height: 18,
        "aria-hidden": "true",
        style: { filter: `drop-shadow(0 0 ${active ? 6 : 3.5}px ${glow})` },
      },
      React.createElement("path", {
        d: "M3.5 5.5v13M20.5 5.5v13",
        fill: "none",
        stroke,
        strokeWidth: "1.9",
        strokeLinecap: "round",
      }),
      React.createElement("path", {
        d: "M6.8 12h10.4M9.6 8.8 6.4 12l3.2 3.2M14.4 8.8 17.6 12l-3.2 3.2",
        fill: "none",
        stroke,
        strokeWidth: "1.75",
        strokeLinecap: "round",
        strokeLinejoin: "round",
      }),
    );
  }
  return <Text style={{ color: stroke, fontSize: 13 }}>|↔|</Text>;
}

function BlendedPlayPauseIcons({
  running,
  paused,
}: {
  running: boolean;
  paused: boolean;
}) {
  const playStroke = running ? ANALOG.neonMint : "#dcecef";
  const playGlow = running ? ANALOG.neonMintGlow : "rgba(196,245,255,0.38)";
  const pauseStroke = paused ? ANALOG.neonButter : "#dcecef";
  const pauseGlow = paused ? ANALOG.neonButterGlow : "rgba(196,245,255,0.38)";

  if (Platform.OS === "web") {
    return (
      <View style={styles.blendedIconsRow}>
        {React.createElement(
          "svg",
          {
            viewBox: "0 0 24 24",
            width: 16.5,
            height: 16.5,
            "aria-hidden": "true",
            style: { filter: `drop-shadow(0 0 ${running ? 7 : 3.5}px ${playGlow})` },
          },
          React.createElement("polygon", {
            points: "6.2,4.8 19.2,12 6.2,19.2",
            fill: running ? "rgba(187,247,208,0.32)" : "rgba(201,221,224,0.14)",
            stroke: playStroke,
            strokeWidth: "1.95",
            strokeLinejoin: "round",
          }),
        )}

        <View style={styles.blendedEtch} />

        {React.createElement(
          "svg",
          {
            viewBox: "0 0 24 24",
            width: 15.5,
            height: 15.5,
            "aria-hidden": "true",
            style: { filter: `drop-shadow(0 0 ${paused ? 7 : 3.5}px ${pauseGlow})` },
          },
          React.createElement("rect", {
            x: "5.8",
            y: "5",
            width: "4",
            height: "14",
            rx: "1.2",
            fill: paused ? "rgba(254,240,184,0.32)" : "rgba(201,221,224,0.14)",
            stroke: pauseStroke,
            strokeWidth: "1.75",
          }),
          React.createElement("rect", {
            x: "14.2",
            y: "5",
            width: "4",
            height: "14",
            rx: "1.2",
            fill: paused ? "rgba(254,240,184,0.32)" : "rgba(201,221,224,0.14)",
            stroke: pauseStroke,
            strokeWidth: "1.75",
          }),
        )}
      </View>
    );
  }
  return (
    <View style={styles.blendedIconsRow}>
      <Text style={{ color: playStroke, fontSize: 14 }}>▶</Text>
      <View style={styles.blendedEtch} />
      <Text style={{ color: pauseStroke, fontSize: 13 }}>❚❚</Text>
    </View>
  );
}

export interface VoiceKnobsProps {
  attack: number;
  delay: number;
  volume: number;
  selectionCount: number;
  onChangeAttack: (value: number) => void;
  onChangeDelay: (value: number) => void;
  onChangeVolume: (value: number) => void;
}

/** Play / pause paddle — rides in the bottom action bar beside the bpm box. */
export interface PlayPaddleProps {
  running: boolean;
  paused: boolean;
  onPress: () => void;
}

export function PlayPaddle({ running, paused, onPress }: PlayPaddleProps) {
  return (
    <Pressable
      testID="deck-play-pause-button"
      accessibilityRole="button"
      accessibilityLabel={running ? "pause loop" : "play loop"}
      onPress={onPress}
      style={({ pressed }) => [
        styles.playPausePaddle,
        analogKeyWebShadow,
        running && styles.playKeyOn,
        paused && !running && styles.pauseKeyOn,
        pressed && styles.pressed,
      ]}
    >
      <NeonTube
        color={paused && !running ? ANALOG.neonButter : ANALOG.neonMint}
        glow={paused && !running ? ANALOG.neonButterGlow : ANALOG.neonMintGlow}
        width={30}
        height={2.2}
        active={running || paused}
        style={styles.keyFilament}
      />
      <BlendedPlayPauseIcons running={running} paused={paused && !running} />
    </Pressable>
  );
}

/**
 * Effector matrix well: Attack (↓), Delay (→) and Volume rotary dials —
 * sits to the right of the instrument selector. sculpts the selected group
 * when selectionCount > 0, or the set-wide expression when 0.
 */
export function VoiceKnobs({
  attack,
  delay,
  volume,
  selectionCount,
  onChangeAttack,
  onChangeDelay,
  onChangeVolume,
}: VoiceKnobsProps) {
  const attackMs = Math.round(quantiseAttack(attack) * 1000);
  const delayMs = Math.round(quantiseDelay(delay) * 1000);
  const volPct = Math.round(clamp01(volume) * 100);
  const matrixEngaged = selectionCount > 0;

  return (
    <View testID="voice-knobs-panel" style={[styles.shell, analogShellWebShadow]}>
      <MetalFaceplate screws screwInset={5} screwSize={7} washOpacity={0.2} />

      <View style={styles.inner}>
        <View
          testID="effector-knobs-well"
          style={[
            styles.knobsWell,
            analogWellWebShadow,
            matrixEngaged && styles.knobsWellMatrix,
          ]}
        >
          <MiniRotaryDial
            id="attack"
            glyph="down"
            a11yName="attack knob"
            value={attack}
            nowNumeric={attackMs}
            readout={attackLabel(attack)}
            maxNumeric={Math.round(ATTACK_STEPS[ATTACK_STEPS.length - 1] * 1000)}
            detentCount={ATTACK_STEPS.length}
            chipColor={ANALOG.neonIce}
            chipGlow={ANALOG.neonIceGlow}
            onChange={onChangeAttack}
          />
          <MiniRotaryDial
            id="delay"
            glyph="right"
            a11yName="delay knob"
            value={delay}
            nowNumeric={delayMs}
            readout={delayLabel(delay)}
            maxNumeric={Math.round(DELAY_STEPS[DELAY_STEPS.length - 1] * 1000)}
            detentCount={DELAY_STEPS.length}
            chipColor={ANALOG.neonMint}
            chipGlow={ANALOG.neonMintGlow}
            onChange={onChangeDelay}
          />
          <MiniRotaryDial
            id="volume"
            glyph="volume"
            a11yName="volume knob"
            value={volume}
            nowNumeric={volPct}
            readout={`${volPct}%`}
            maxNumeric={100}
            detentCount={11}
            chipColor={ANALOG.neonButter}
            chipGlow={ANALOG.neonButterGlow}
            onChange={onChangeVolume}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: "relative",
    overflow: "hidden",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ANALOG.rim,
    backgroundColor: ANALOG.metal2,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  inner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    zIndex: 1,
  },
  knobsWell: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: ANALOG.wellBorder,
    backgroundColor: ANALOG.well,
  },
  knobsWellMatrix: {
    borderColor: "rgba(155,238,255,0.52)",
  },
  knobUnit: {
    alignItems: "center",
    justifyContent: "center",
  },
  dialOuter: {
    width: DIAL_SIZE + ARC_INSET * 2,
    height: DIAL_SIZE + ARC_INSET * 2,
    alignItems: "center",
    justifyContent: "center",
  },
  svgWrap: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
  },
  dial: {
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    borderRadius: DIAL_SIZE / 2,
    borderWidth: 0,
    backgroundColor: ANALOG.metal1,
    overflow: "hidden",
  },
  cap: {
    position: "absolute",
    left: CAP_INSET,
    right: CAP_INSET,
    top: CAP_INSET,
    bottom: CAP_INSET,
    borderRadius: (DIAL_SIZE - CAP_INSET * 2) / 2,
    borderWidth: 1,
    borderColor: "rgba(82,125,126,0.42)",
    backgroundColor: "#12181c",
    alignItems: "center",
    justifyContent: "center",
  },
  needle: {
    position: "absolute",
    top: 1.5,
    left: (DIAL_SIZE - 2.5) / 2,
    width: 2.5,
    height: 5,
    borderRadius: 1.2,
    shadowOpacity: 0.95,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  playPausePaddle: {
    width: 70,
    height: 40,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "rgba(182,216,224,0.42)",
    backgroundColor: ANALOG.keyMid,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    flexShrink: 0,
  },
  blendedIconsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 1,
  },
  blendedEtch: {
    width: 1,
    height: 15,
    backgroundColor: "rgba(196,245,255,0.18)",
  },
  keyFilament: {
    position: "absolute",
    top: 3,
  },
  reorientKeyOn: {
    borderColor: "rgba(196,245,255,0.52)",
  },
  playKeyOn: {
    borderColor: "rgba(187,247,208,0.68)",
  },
  pauseKeyOn: {
    borderColor: "rgba(254,240,184,0.68)",
  },
  pressed: {
    opacity: 0.72,
  },
});
