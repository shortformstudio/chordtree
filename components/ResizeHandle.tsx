import React, { useEffect, useRef, useState, type RefObject } from "react";
import { Platform, StyleSheet, View, type GestureResponderEvent, type ViewStyle } from "react-native";

import { colors } from "@/constants/colors";
import { clampLength, type PatternNote } from "@/lib/music/sequencer";

interface ResizeHandleProps {
  note: PatternNote;
  /** first step at the left edge of the canvas */
  viewStart: number;
  /** pixels per step */
  stepWidth: number;
  /** steps in the loop */
  steps: number;
  /** right-edge anchor x & box geometry inside the canvas */
  boxLeft: number;
  boxWidth: number;
  top: number;
  height: number;
  selected: boolean;
  /** the canvas itself, used to turn a screen coordinate into a step */
  canvasRef: RefObject<unknown>;
  /** focus this note into selection when resize drag starts (never toggles/deletes an already-selected note) */
  onFocus: (note: PatternNote) => void;
  /** tap pass-through when user clicks near the right edge without dragging */
  onTap?: (note: PatternNote) => void;
  onResize: (pitch: number, step: number, length: number) => void;
}

const HIT_WIDTH = 22;
const VERTICAL_PAD = 7;

/**
 * Wide, high-sensitivity drag zone around the right edge of every note block.
 * Straddles the right tail of the block and reaches +20px past the right edge
 * (and ±8px vertically) so click-dragging or touch-dragging to extend/shorten
 * note length catches effortlessly without requiring a prior selection tap.
 */
export function ResizeHandle({
  note,
  viewStart,
  stepWidth,
  steps,
  boxLeft,
  boxWidth,
  top,
  height,
  selected,
  canvasRef,
  onFocus,
  onTap,
  onResize,
}: ResizeHandleProps) {
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [activeDrag, setActiveDrag] = useState(false);

  // Straddle 11px inside and 11px outside the right edge while preserving the left half
  // of every note body (and >75% of any adjacent neighbor note) for smooth tap/drag movement.
  const handleLeft = Math.max(
    boxLeft + Math.min(14, Math.floor(boxWidth * 0.5)),
    boxLeft + boxWidth - 11,
  );
  const barOffsetInHandle = Math.max(2, Math.min(HIT_WIDTH - 4, boxLeft + boxWidth - handleLeft - 2));

  const lengthAtCanvasX = (x: number): number => {
    if (stepWidth <= 0) return note.length;
    const spanned = x / stepWidth + 1 - (note.step - viewStart);
    return clampLength(spanned, note.step, steps);
  };

  const liveRef = useRef({
    note,
    viewStart,
    stepWidth,
    steps,
    handleLeft,
    onFocus,
    onTap,
    onResize,
    lengthAtCanvasX,
  });
  liveRef.current = {
    note,
    viewStart,
    stepWidth,
    steps,
    handleLeft,
    onFocus,
    onTap,
    onResize,
    lengthAtCanvasX,
  };

  const applyClientX = (clientX: number): void => {
    const node = canvasRef.current as {
      getBoundingClientRect?: () => { left: number };
    } | null;
    const box = node?.getBoundingClientRect?.();
    if (!box) return;
    const cur = liveRef.current;
    cur.onResize(cur.note.pitch, cur.note.step, cur.lengthAtCanvasX(clientX - box.left));
  };

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const node = ref.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;

    let pointerId: number | null = null;
    let startClientX = 0;
    let dragged = false;

    const down = (e: PointerEvent): void => {
      if (pointerId !== null) return;
      e.stopPropagation();
      e.preventDefault();
      pointerId = e.pointerId;
      startClientX = e.clientX;
      dragged = false;
      setActiveDrag(true);
    };

    const move = (e: PointerEvent): void => {
      if (pointerId === null || e.pointerId !== pointerId) return;
      e.preventDefault();
      if (!dragged) {
        if (Math.abs(e.clientX - startClientX) < 2) return;
        dragged = true;
        liveRef.current.onFocus(liveRef.current.note);
      }
      applyClientX(e.clientX);
    };

    const up = (e: PointerEvent): void => {
      if (pointerId === null || e.pointerId !== pointerId) return;
      const wasDragged = dragged;
      pointerId = null;
      dragged = false;
      setActiveDrag(false);
      if (!wasDragged) {
        liveRef.current.onTap?.(liveRef.current.note);
      }
    };

    const cancel = (): void => {
      pointerId = null;
      dragged = false;
      setActiveDrag(false);
    };

    node.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);

    return () => {
      node.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** native: responder coordinates arrive local to this handle */
  const onResponderGrant = (): void => {
    if (Platform.OS === "web") return;
    setActiveDrag(true);
    liveRef.current.onFocus(liveRef.current.note);
  };

  const onResponderMove = (event: GestureResponderEvent): void => {
    if (Platform.OS === "web") return;
    const native = event.nativeEvent as unknown as {
      locationX?: number;
      clientX?: number;
    };
    const cur = liveRef.current;
    if (typeof native.locationX === "number") {
      cur.onResize(
        cur.note.pitch,
        cur.note.step,
        cur.lengthAtCanvasX(cur.handleLeft + native.locationX),
      );
      return;
    }
    if (typeof native.clientX === "number") applyClientX(native.clientX);
  };

  const onResponderRelease = (): void => {
    if (Platform.OS === "web") return;
    setActiveDrag(false);
  };

  const webCursorStyle: ViewStyle | undefined =
    Platform.OS === "web"
      ? ({
          cursor: "ew-resize",
          touchAction: "none",
        } as unknown as ViewStyle)
      : undefined;

  return (
    <View
      ref={ref}
      testID="note-resize-handle"
      accessibilityLabel="drag to change length"
      onStartShouldSetResponder={() => Platform.OS !== "web"}
      onMoveShouldSetResponder={() => Platform.OS !== "web"}
      onResponderGrant={onResponderGrant}
      onResponderMove={onResponderMove}
      onResponderRelease={onResponderRelease}
      onResponderTerminate={onResponderRelease}
      style={[
        styles.hitZone,
        webCursorStyle,
        {
          left: handleLeft,
          top: top - VERTICAL_PAD,
          width: HIT_WIDTH,
          height: height + VERTICAL_PAD * 2,
        },
      ]}
    >
      <View
        pointerEvents="none"
        style={[
          styles.gripBar,
          {
            left: barOffsetInHandle,
            top: VERTICAL_PAD + 2,
            height: Math.max(4, height - 4),
            opacity: selected || activeDrag ? 0.95 : 0.45,
            backgroundColor: selected || activeDrag ? "#c4f5ff" : colors.noteEdgeStrong,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  hitZone: {
    position: "absolute",
    zIndex: 28,
  },
  gripBar: {
    position: "absolute",
    width: 3,
    borderRadius: 2,
  },
});
