import { LinearGradient } from "expo-linear-gradient";
import React, { useRef, useState, type RefObject } from "react";
import { Platform, Pressable, StyleSheet, View, type GestureResponderEvent, type ViewStyle } from "react-native";

import { ANALOG } from "./AnalogHardware";
import { colors, RADIUS } from "@/constants/colors";
import type { PatternNote } from "@/lib/music/sequencer";
import { ResizeHandle } from "./ResizeHandle";

export interface NoteBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Cell {
  pitch: number;
  step: number;
}

export interface DragDelta {
  dPitch: number;
  dStep: number;
}

interface NoteBlockProps {
  note: PatternNote;
  box: NoteBox;
  selected: boolean;
  defaultVolume?: number;
  live?: boolean;
  variation?: boolean;
  dimmed?: boolean;
  interactive: boolean;
  windowLow?: number;
  windowHigh?: number;
  groupPreviewDelta?: DragDelta | null;
  onDragPreview?: (delta: DragDelta | null) => void;
  boxFor: (pitch: number, step: number, length: number) => NoteBox | null;
  cellAt: (x: number, y: number) => Cell;
  canvasRef: RefObject<unknown>;
  viewStart: number;
  stepWidth: number;
  steps: number;
  onSelect: (note: PatternNote) => void;
  onHold: (note: PatternNote) => void;
  onResize: (pitch: number, step: number, length: number) => void;
  onMove: (pitch: number, step: number, toPitch: number, toStep: number) => void;
}

const DRAG_SLOP = 5;

/**
 * Logic Pro DAW-style MIDI region block:
 * Flush within its horizontal semitone lane (never bleeding into neighboring pitch
 * rows), crisp 1px perimeter separation, bright onset cap on the left, and clean
 * internal horizontal velocity bar.
 */
export function NoteBlock({
  note,
  box,
  selected,
  defaultVolume = 0.8,
  live: isLive = false,
  variation: isVariation = false,
  dimmed = false,
  interactive,
  windowLow = 0,
  windowHigh = 127,
  groupPreviewDelta = null,
  onDragPreview,
  boxFor,
  cellAt,
  canvasRef,
  viewStart,
  stepWidth,
  steps,
  onSelect,
  onHold,
  onResize,
  onMove,
}: NoteBlockProps) {
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [target, setTarget] = useState<Cell | null>(null);

  const peerPreviewBox =
    !target && selected && groupPreviewDelta
      ? boxFor(
          Math.min(windowHigh, Math.max(windowLow, note.pitch + groupPreviewDelta.dPitch)),
          Math.min(Math.max(0, steps - 1), Math.max(0, note.step + groupPreviewDelta.dStep)),
          note.length,
        )
      : null;
  const shown = target
    ? (boxFor(target.pitch, target.step, note.length) ?? box)
    : (peerPreviewBox ?? box);
  const shownRef = useRef(shown);
  shownRef.current = shown;

  const grab = useRef<{
    canvasX: number;
    canvasY: number;
    startLeft: number;
    startTop: number;
    offsetX: number;
    offsetY: number;
    moved: boolean;
    pointerId?: number;
  } | null>(null);
  const suppressClick = useRef(false);
  const targetRef = useRef<Cell | null>(null);
  targetRef.current = target;

  React.useEffect(() => {
    if (!interactive && grab.current) {
      grab.current = null;
      targetRef.current = null;
      setTarget(null);
      onDragPreview?.(null);
    }
  }, [interactive, onDragPreview]);

  const live = useRef({
    boxFor,
    cellAt,
    onMove,
    onDragPreview,
    note,
    selected,
    stepWidth,
    interactive,
  });
  live.current = {
    boxFor,
    cellAt,
    onMove,
    onDragPreview,
    note,
    selected,
    stepWidth,
    interactive,
  };

  const canvasPoint = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const node = canvasRef.current as {
      getBoundingClientRect?: () => { left: number; top: number };
    } | null;
    const bounds = node?.getBoundingClientRect?.();
    if (!bounds) return null;
    return { x: clientX - bounds.left, y: clientY - bounds.top };
  };

  const track = (pointerX: number, pointerY: number): void => {
    const start = grab.current;
    if (!start) return;

    if (!start.moved) {
      const travel = Math.hypot(pointerX - start.canvasX, pointerY - start.canvasY);
      if (travel < DRAG_SLOP) return;
      start.moved = true;
      suppressClick.current = true;
    }

    const left = pointerX - start.offsetX;
    const top = pointerY - start.offsetY;
    // Anchor cell lookup to the note's onset (first step center) rather than full-box midpoint
    // so multi-step notes track 1:1 under the cursor with zero +2 step jump on drag start.
    const onsetCenterOffset = Math.min(
      shownRef.current.width * 0.5,
      Math.max(2, live.current.stepWidth * 0.5),
    );
    const cell = live.current.cellAt(left + onsetCenterOffset, top + shownRef.current.height * 0.5);

    const current = targetRef.current;
    if (!current || current.pitch !== cell.pitch || current.step !== cell.step) {
      targetRef.current = cell;
      setTarget(cell);
      if (live.current.selected) {
        live.current.onDragPreview?.({
          dPitch: cell.pitch - live.current.note.pitch,
          dStep: cell.step - live.current.note.step,
        });
      }
    }
  };

  const land = (): void => {
    const start = grab.current;
    const cell = targetRef.current;
    grab.current = null;
    targetRef.current = null;
    setTarget(null);
    live.current.onDragPreview?.(null);
    if (!start?.moved || !cell) return;
    const { note: source, onMove: move } = live.current;
    if (cell.pitch === source.pitch && cell.step === source.step) return;
    move(source.pitch, source.step, cell.pitch, cell.step);
  };

  const begin = (pointerX: number, pointerY: number, pointerId?: number): void => {
    if (!live.current.interactive) return;
    suppressClick.current = false;
    const active = box;
    grab.current = {
      canvasX: pointerX,
      canvasY: pointerY,
      startLeft: active.left,
      startTop: active.top,
      offsetX: pointerX - active.left,
      offsetY: pointerY - active.top,
      moved: false,
      pointerId,
    };
  };

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const node = ref.current as unknown as {
      addEventListener?: (type: string, handler: (event: PointerEvent) => void) => void;
      removeEventListener?: (type: string, handler: (event: PointerEvent) => void) => void;
      getBoundingClientRect?: () => { left: number; top: number };
    } | null;
    if (!node?.addEventListener || !node.getBoundingClientRect) return;

    const down = (event: PointerEvent): void => {
      if (grab.current) return;
      const point = canvasPoint(event.clientX, event.clientY);
      if (point) begin(point.x, point.y, event.pointerId);
    };
    const move = (event: PointerEvent): void => {
      if (!grab.current) return;
      if (grab.current.pointerId !== undefined && event.pointerId !== grab.current.pointerId) return;
      const point = canvasPoint(event.clientX, event.clientY);
      if (!point) return;
      if (grab.current.moved) event.preventDefault();
      track(point.x, point.y);
    };
    const up = (event: PointerEvent): void => {
      if (!grab.current) return;
      if (grab.current.pointerId !== undefined && event.pointerId !== grab.current.pointerId) return;
      land();
    };
    const cancelDrag = (): void => {
      if (!grab.current) return;
      grab.current = null;
      targetRef.current = null;
      setTarget(null);
      live.current.onDragPreview?.(null);
    };

    node.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancelDrag);
    window.addEventListener("blur", cancelDrag);
    return () => {
      node.removeEventListener?.("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancelDrag);
      window.removeEventListener("blur", cancelDrag);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onResponderGrant = (event: GestureResponderEvent): void => {
    if (Platform.OS === "web") return;
    const native = event.nativeEvent as unknown as { locationX?: number; locationY?: number };
    if (typeof native.locationX !== "number" || typeof native.locationY !== "number") return;
    begin(box.left + native.locationX, box.top + native.locationY);
  };

  const onResponderMove = (event: GestureResponderEvent): void => {
    if (Platform.OS === "web" || !grab.current) return;
    const native = event.nativeEvent as unknown as { locationX?: number; locationY?: number };
    if (typeof native.locationX !== "number" || typeof native.locationY !== "number") return;
    track(grab.current.startLeft + native.locationX, grab.current.startTop + native.locationY);
  };

  const onResponderRelease = (): void => land();
  const onResponderTerminate = (): void => land();

  const press = (): void => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (!live.current.interactive) return;
    onSelect(note);
  };

  const effVolume =
    typeof note.volume === "number" && Number.isFinite(note.volume)
      ? Math.min(1, Math.max(0, note.volume))
      : defaultVolume;
  const effAttack =
    typeof note.attack === "number" && Number.isFinite(note.attack)
      ? Math.min(1, Math.max(0, note.attack))
      : 0;
  const effDelay =
    typeof note.delay === "number" && Number.isFinite(note.delay)
      ? Math.min(1, Math.max(0, note.delay))
      : 0;
  const hasCustomAttack = effAttack > 0.01;
  const hasCustomDelay = effDelay > 0.01;
  const hasCustomVolume = typeof note.volume === "number" && Number.isFinite(note.volume);
  const hasCustomFx = hasCustomAttack || hasCustomDelay || hasCustomVolume;

  const edge = isVariation
    ? colors.variationEdge
    : isLive
      ? "#c2e3ff"
      : selected
        ? "#e4f6ff"
        : hasCustomFx
          ? "#8ed8ff"
          : "#68b3ff";
  const face: [string, string] = isVariation
    ? [colors.variationTop, colors.variationBottom]
    : isLive
      ? ["rgba(102,182,255,0.96)", "rgba(28,108,238,0.94)"]
      : selected
        ? [colors.noteFaceTopOn, colors.noteFaceBottomOn]
        : [colors.noteFaceTop, colors.noteFaceBottom];
  const specularColor = isVariation ? "rgba(255,238,186,0.82)" : "rgba(220,242,255,0.68)";
  const blockTestId = isVariation
    ? "variation-note-block"
    : isLive
      ? "live-note-block"
      : "note-block";

  const webShadow: ViewStyle | undefined =
    Platform.OS === "web"
      ? ({
          touchAction: "none",
          userSelect: "none",
          cursor: interactive && !isLive && !isVariation ? "grab" : "default",
          boxShadow: isVariation
            ? "0 1px 4px rgba(0,0,0,0.65), 0 0 8px rgba(255,168,24,0.32)"
            : selected
              ? "0 1px 4px rgba(0,0,0,0.7), 0 0 9px rgba(88,168,255,0.45)"
              : "0 1px 3px rgba(0,0,0,0.62)",
        } as unknown as ViewStyle)
      : undefined;

  return (
    <>
      <Pressable
        ref={ref}
        testID={blockTestId}
        pointerEvents={isLive || isVariation ? "none" : "auto"}
        onPress={press}
        onLongPress={() => onHold(note)}
        delayLongPress={380}
        disabled={!interactive || isLive || isVariation}
        accessibilityLabel={selected ? "selected note — drag to move" : "note — drag to move"}
        onStartShouldSetResponder={() =>
          Platform.OS !== "web" && interactive && !isLive && !isVariation
        }
        onMoveShouldSetResponder={() =>
          Platform.OS !== "web" && interactive && !isLive && !isVariation
        }
        onResponderGrant={onResponderGrant}
        onResponderMove={onResponderMove}
        onResponderRelease={onResponderRelease}
        onResponderTerminate={onResponderTerminate}
        style={[
          {
            position: "absolute",
            left: shown.left,
            top: shown.top,
            width: shown.width,
            height: shown.height,
            borderRadius: RADIUS.note,
            overflow: "hidden",
            borderWidth: 1,
            borderColor: edge,
            backgroundColor: isVariation ? "rgba(38,18,0,0.72)" : "rgba(8,22,46,0.78)",
            opacity: dimmed ? 0.28 : isLive || isVariation ? 1 : 0.22 + effVolume * 0.78,
            zIndex: isVariation ? 16 : 12,
          },
          webShadow,
        ]}
      >
        <LinearGradient
          pointerEvents="none"
          colors={face}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {/* Attack ramp-up transparency gradient from the left edge */}
        {hasCustomAttack && !isLive && !isVariation ? (
          <LinearGradient
            pointerEvents="none"
            testID="note-fx-attack-ramp"
            colors={[
              "rgba(9,15,24,0.88)",
              "rgba(9,15,24,0.42)",
              "rgba(9,15,24,0)",
            ]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: `${Math.min(76, Math.round(16 + effAttack * 60))}%`,
            }}
          />
        ) : null}

        {/* Left perimeter line: Attack (neonIce — cyan-ice matching the ↓ attack knob) */}
        <View
          pointerEvents="none"
          testID="note-fx-attack"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: hasCustomAttack ? 2.5 : 2,
            backgroundColor: hasCustomAttack ? ANALOG.neonIce : specularColor,
            opacity: hasCustomAttack ? 0.55 + effAttack * 0.45 : 0.72,
          }}
        />

        {/* Top perimeter line: Volume (neonButter — warm yellow matching the speaker knob) */}
        <View
          pointerEvents="none"
          testID="note-fx-volume"
          style={{
            position: "absolute",
            left: 2,
            width: `${Math.round(Math.max(12, effVolume * 100))}%`,
            top: 0,
            height: hasCustomVolume ? 2.5 : 1.5,
            backgroundColor: hasCustomVolume ? ANALOG.neonButter : specularColor,
            opacity: hasCustomVolume ? 0.5 + effVolume * 0.5 : 0.45,
          }}
        />

        {/* Logic Pro internal horizontal velocity / volume expression line */}
        {shown.width >= 10 && shown.height >= 9 ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 4,
              width: Math.max(
                3,
                Math.round((shown.width - 8) * Math.max(0.12, effVolume * 0.92)),
              ),
              top: Math.floor(shown.height / 2),
              height: selected ? 2 : 1.5,
              borderRadius: 1,
              opacity: 0.35 + effVolume * 0.65,
              backgroundColor: isVariation
                ? "rgba(255,248,214,0.78)"
                : selected
                  ? "#f0fbff"
                  : "rgba(232,246,255,0.68)",
            }}
          />
        ) : null}
      </Pressable>

      {/* Delay trailing blue line extending from bottom edge to represent how long the note persists */}
      {hasCustomDelay && !isLive && !isVariation && !dimmed ? (
        <LinearGradient
          pointerEvents="none"
          testID="note-fx-delay"
          colors={["rgba(96,165,250,0.92)", "rgba(56,189,248,0.45)", "rgba(56,189,248,0)"]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={{
            position: "absolute",
            left: shown.left + 2,
            top: shown.top + shown.height - 1.5,
            width: shown.width + Math.max(12, Math.round(stepWidth * (1 + effDelay * 7))),
            height: 2,
            borderRadius: 1,
            zIndex: 11,
          }}
        />
      ) : null}

      {interactive && !isLive && !isVariation && !dimmed ? (
        <ResizeHandle
          note={note}
          viewStart={viewStart}
          stepWidth={stepWidth}
          steps={steps}
          boxLeft={shown.left}
          boxWidth={shown.width}
          top={shown.top}
          height={shown.height}
          selected={selected}
          canvasRef={canvasRef}
          onFocus={onHold}
          onTap={onSelect}
          onResize={onResize}
        />
      ) : null}
    </>
  );
}
