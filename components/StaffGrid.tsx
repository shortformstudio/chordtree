import React, { useEffect, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from "react-native";

import { colors } from "@/constants/colors";
import { font } from "@/constants/typography";
import { useElementSize } from "@/hooks/useElementSize";
import { isBlackKey, pitchClass, WINDOW_COLUMNS, windowNotes } from "@/lib/music/pitch";
import { divisionLine, measurePlan, rowAtY, rowBands } from "@/lib/music/staff";
import { clampStep, type PatternNote } from "@/lib/music/sequencer";
import { NoteBlock, type DragDelta, type NoteBox } from "./NoteBlock";
import { RULER_HEIGHT } from "./PitchLabels";

/** The tallest pitch window a stretched frame may reveal — an octave plus a bit. */
const MAX_PITCH_ROWS = 25;

/**
 * Row height of the reference layout (a 13-row frame at the design size):
 * anything taller than 13 of these reveals further pitch rows.
 */
const REFERENCE_ROW_PX = 49.5;

/** Two taps on the same cell inside this window count as one double-tap. */
const DOUBLE_TAP_MS = 320;

/** A swallowed second tap also swallows the click it would otherwise produce. */
const CLICK_GUARD_MS = 450;

interface StaffGridProps {
  windowStart: number;
  pattern: PatternNote[];
  liveNotes?: readonly PatternNote[];
  livePitch?: number | null;
  variationNotes?: readonly PatternNote[];
  /** reports the row count the canvas settled on, so the gutter matches exactly */
  onRowsChange?: (rows: number) => void;
  highlightPcs: number[];
  selected: PatternNote[];
  defaultVolume?: number;
  interactive: boolean;
  viewStart: number;
  visible: number;
  resolution: number;
  steps: number;
  onToggle: (pitch: number, step: number) => void;
  onTapNote?: (note: PatternNote) => void;
  onSelect: (notes: PatternNote[]) => void;
  onHoldNote: (note: PatternNote) => void;
  onResize: (pitch: number, step: number, length: number) => void;
  onMove: (pitch: number, step: number, toPitch: number, toStep: number) => void;
  onZoomAt?: (targetVisible: number, anchorRatio?: number) => void;
  onCancelTapToggle?: () => void;
  onSeek?: (step: number) => void;
  onClear: () => void;
  canClear: boolean;
  hideClear?: boolean;
  hideRuler?: boolean;
}

interface Band {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Logic Pro DAW-style MIDI Piano Roll Note Grid:
 * - Dedicated 18px top timeline ruler with measure numbers (1..4) and quarter-note
 *   beat tick marks so ruler numbers never overlap top-row notes.
 * - Evenly spaced chromatic lanes with crisp neutral DAW natural (#1f2832) vs
 *   accidental (#151b22) contrast and 1px horizontal dividers across every semitone.
 * - Three-tier vertical rhythmic hierarchy: glowing cyan major measure lines,
 *   medium beat lines, and clean subdivision step lines (16th / 32nd / 64th).
 */
export function StaffGrid({
  windowStart,
  pattern,
  liveNotes = [],
  livePitch = null,
  variationNotes = [],
  onRowsChange,
  highlightPcs,
  selected,
  defaultVolume = 0.8,
  interactive,
  viewStart,
  visible,
  resolution,
  steps,
  onToggle,
  onTapNote,
  onSelect,
  onHoldNote,
  onResize,
  onMove,
  onZoomAt,
  onCancelTapToggle,
  onSeek,
  onClear,
  canClear,
  hideClear = false,
  hideRuler = false,
}: StaffGridProps) {
  const { ref, size, onLayout } = useElementSize();

  /**
   * Fixed row height: the canvas keeps the row size it had with the controls
   * visible, and a taller canvas simply reveals more pitch rows instead of
   * stretching the ones already on screen.
   */
  /**
   * Fixed row height: the canvas keeps the row size of the 13-row reference
   * layout, so a taller canvas reveals more pitch rows instead of stretching
   * the ones already on screen.
   */
  const rowCount =
    size.height > 0
      ? Math.max(WINDOW_COLUMNS, Math.min(MAX_PITCH_ROWS, Math.round(size.height / REFERENCE_ROW_PX)))
      : WINDOW_COLUMNS;
  const reportedRows = useRef(WINDOW_COLUMNS);
  useEffect(() => {
    if (reportedRows.current === rowCount) return;
    reportedRows.current = rowCount;
    onRowsChange?.(rowCount);
  }, [rowCount, onRowsChange]);

  const notes = windowNotes(windowStart, rowCount);
  const treeMode = variationNotes.length > 0;

  const safeVisible = Math.max(1, visible);
  const stepW = size.width > 0 ? size.width / safeVisible : 0;
  const viewEnd = viewStart + safeVisible;

  const bands = size.height > 0 ? rowBands(notes.length, size.height) : [];

  const snap = (value: number): number => Math.round(value);
  const divisionX = (column: number): number =>
    divisionLine(column, safeVisible, size.width);

  /**
   * Slightly compact Logic-style MIDI region centered cleanly inside its grid lane.
   * `bottom` parks the block in the lower half of the lane instead, so the gold
   * chordtree layer never hides the blue original underneath it.
   */
  const boxFor = (pitch: number, step: number, length: number, bottom = false): NoteBox | null => {
    const column = notes.indexOf(pitch);
    const band = column >= 0 ? bands[notes.length - 1 - column] : undefined;
    if (!band || stepW <= 0) return null;
    const left = divisionX(step - viewStart);
    const right = divisionX(step - viewStart + length);
    const noteHeight = Math.max(5, Math.round(band.height * (bottom ? 0.5 : 0.74)));
    const top = bottom
      ? band.top + band.height - noteHeight - 2
      : band.top + (band.height - noteHeight) / 2;
    return {
      left,
      top,
      width: Math.max(6, right - left - 1),
      height: noteHeight,
    };
  };

  const cellAt = (x: number, y: number): { pitch: number; step: number } => {
    const column = Math.max(0, Math.min(safeVisible - 1, Math.floor(x / Math.max(0.01, stepW))));
    const step = clampStep(viewStart + column, steps);
    const pitch = notes[Math.min(Math.max(0, rowAtY(y, notes.length, size.height)), notes.length - 1)];
    return { pitch: Number.isFinite(pitch) ? pitch : notes[0], step };
  };

  const localPoint = (event: GestureResponderEvent): { x: number; y: number } | null => {
    const native = event.nativeEvent as unknown as {
      locationX?: number;
      locationY?: number;
      clientX?: number;
      clientY?: number;
      pageX?: number;
      pageY?: number;
      changedTouches?: Array<{ pageX?: number; pageY?: number }>;
    };

    let x: number | null = null;
    let y: number | null = null;

    if (typeof native.locationX === "number" && typeof native.locationY === "number") {
      x = native.locationX;
      y = native.locationY;
    } else {
      const node = ref.current as unknown as {
        getBoundingClientRect?: () => { left: number; top: number };
      } | null;
      const box = node?.getBoundingClientRect?.();
      if (!box) return null;

      if (typeof native.clientX === "number" && typeof native.clientY === "number") {
        x = native.clientX - box.left;
        y = native.clientY - box.top;
      } else {
        const touch =
          native.changedTouches && native.changedTouches.length > 0 ? native.changedTouches[0] : null;
        const pageX = touch?.pageX ?? native.pageX;
        const pageY = touch?.pageY ?? native.pageY;
        if (typeof pageX !== "number" || typeof pageY !== "number") return null;
        const scrollX = typeof window !== "undefined" ? window.scrollX : 0;
        const scrollY = typeof window !== "undefined" ? window.scrollY : 0;
        x = pageX - scrollX - box.left;
        y = pageY - scrollY - box.top;
      }
    }

    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x: x as number, y: y as number };
  };

  const [band, setBand] = useState<Band | null>(null);
  const [groupPreviewDelta, setGroupPreviewDelta] = useState<DragDelta | null>(null);
  const press = useRef<{ x: number; y: number; moved: boolean; pointerId?: number } | null>(null);
  const lastWranglerSigRef = useRef<string | null>(null);
  const squishZoomRef = useRef<{
    startX: number;
    startY: number;
    startVisible: number;
    anchorRatio: number;
    dragged: boolean;
    pointerId?: number;
  } | null>(null);
  const lastTapRef = useRef<{ at: number; x: number; y: number; pitch: number } | null>(null);
  const bandRef = useRef<Band | null>(null);
  bandRef.current = band;

  React.useEffect(() => {
    if (!interactive && press.current) {
      press.current = null;
      lastWranglerSigRef.current = null;
      setBand(null);
      setGroupPreviewDelta(null);
    }
  }, [interactive]);

  const live = useRef({
    cellAt,
    boxFor,
    onToggle,
    onSelect,
    onZoomAt,
      onCancelTapToggle,
    interactive,
    pattern,
    visible: safeVisible,
    width: size.width,
    ready: false,
  });
  live.current = {
    cellAt,
    boxFor,
    onToggle,
    onSelect,
    onZoomAt,
      onCancelTapToggle,
    interactive,
    pattern,
    visible: safeVisible,
    width: size.width,
    ready: stepW > 0 && size.height > 0,
  };

  /**
   * Second tap on the same pitch cell inside the double-tap window: swallow it
   * so the first tap's place/delete stands (a pure double-tap therefore places
   * on empty ground and deletes on an occupied cell). the squish zoom only
   * engages if that second tap turns into a drag.
   */
  const tryDoubleTapZoom = (x: number, y: number, pointerId?: number): boolean => {
    const prevTap = lastTapRef.current;
    if (!prevTap) return false;
    const now = Date.now();
    const cell = live.current.cellAt(x, y);
    if (
      now - prevTap.at < DOUBLE_TAP_MS &&
      cell.pitch === prevTap.pitch &&
      Math.hypot(x - prevTap.x, y - prevTap.y) < 22 &&
      live.current.onZoomAt
    ) {
      lastTapRef.current = null;
      const anchorRatio = live.current.width > 0 ? x / live.current.width : 0.5;
      squishZoomRef.current = {
        startX: x,
        startY: y,
        startVisible: live.current.visible,
        anchorRatio,
        dragged: false,
        pointerId,
      };
      return true;
    }
    return false;
  };

  const beginPress = (x: number, y: number, pointerId?: number): void => {
    if (!live.current.interactive || !live.current.ready) return;
    if (tryDoubleTapZoom(x, y, pointerId)) return;
    lastWranglerSigRef.current = null;
    press.current = { x, y, moved: false, pointerId };
  };

  const trackPress = (x: number, y: number): void => {
    const zoom = squishZoomRef.current;
    if (zoom) {
      const dx = x - zoom.startX;
      const dy = y - zoom.startY;
      if (!zoom.dragged && Math.hypot(dx, dy) < 4) return;
      if (!zoom.dragged) {
        zoom.dragged = true;
        // the second tap became a real zoom drag: drop the note the first tap left
        live.current.onCancelTapToggle?.();
      }
      const delta = dy + dx * 0.55;
      const factor = Math.pow(2, -delta / 85);
      live.current.onZoomAt?.(zoom.startVisible * factor, zoom.anchorRatio);
      return;
    }

    const start = press.current;
    if (!start) return;
    if (!start.moved) {
      if (Math.hypot(x - start.x, y - start.y) < 4) return;
      start.moved = true;
    }
    const next: Band = {
      x0: Math.min(start.x, x),
      y0: Math.min(start.y, y),
      x1: Math.max(start.x, x),
      y1: Math.max(start.y, y),
    };
    const current = bandRef.current;
    if (
      !current ||
      current.x0 !== next.x0 ||
      current.y0 !== next.y0 ||
      current.x1 !== next.x1 ||
      current.y1 !== next.y1
    ) {
      setBand(next);
      // Live selection wrangler collection: update selection only when enclosed set changes
      const hits = live.current.pattern.filter((note) => {
        const box = live.current.boxFor(note.pitch, note.step, note.length);
        if (!box) return false;
        return (
          box.left < next.x1 &&
          box.left + box.width > next.x0 &&
          box.top < next.y1 &&
          box.top + box.height > next.y0
        );
      });
      const sig = hits.map((n) => `${n.pitch}:${n.step}`).join(",");
      if (sig !== lastWranglerSigRef.current) {
        lastWranglerSigRef.current = sig;
        live.current.onSelect(hits);
      }
    }
  };

  const endPress = (): void => {
    const zoom = squishZoomRef.current;
    if (zoom) {
      // pure double-tap (no drag): keep the first tap's place/delete and do nothing else
      squishZoomRef.current = null;
      return;
    }

    const start = press.current;
    const drawn = bandRef.current;
    press.current = null;
    lastWranglerSigRef.current = null;
    setBand(null);
    if (!start) return;

    if (start.moved && drawn) {
      const hits = live.current.pattern.filter((note) => {
        const box = live.current.boxFor(note.pitch, note.step, note.length);
        if (!box) return false;
        return (
          box.left < drawn.x1 &&
          box.left + box.width > drawn.x0 &&
          box.top < drawn.y1 &&
          box.top + box.height > drawn.y0
        );
      });
      live.current.onSelect(hits);
      return;
    }

    const cell = live.current.cellAt(start.x, start.y);
    lastTapRef.current = { at: Date.now(), x: start.x, y: start.y, pitch: cell.pitch };
    live.current.onToggle(cell.pitch, cell.step);
  };

  const handleGrant = (event: GestureResponderEvent): void => {
    const point = localPoint(event);
    if (point) beginPress(point.x, point.y);
  };

  const handleMove = (event: GestureResponderEvent): void => {
    const point = localPoint(event);
    if (point) trackPress(point.x, point.y);
  };

  const handleRelease = (): void => endPress();

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const node = ref.current as unknown as {
      addEventListener?: (
        type: string,
        handler: (event: PointerEvent) => void,
        options?: boolean | AddEventListenerOptions,
      ) => void;
      removeEventListener?: (
        type: string,
        handler: (event: PointerEvent) => void,
        options?: boolean | EventListenerOptions,
      ) => void;
      getBoundingClientRect?: () => { left: number; top: number; width: number };
    } | null;
    if (!node?.addEventListener || !node.getBoundingClientRect) return;

    const point = (event: PointerEvent): { x: number; y: number } | null => {
      const box = node.getBoundingClientRect?.();
      if (!box) return null;
      return { x: event.clientX - box.left, y: event.clientY - box.top };
    };
    const activePointers = new Map<number, { x: number; y: number }>();
    let suppressClickUntil = 0;
    let pinchSession: { startDist: number; startVisible: number; anchorRatio: number } | null = null;

    // Capture-phase double-tap: pair Tap 1 with Tap 2 on the same pitch cell
    // within DOUBLE_TAP_MS — including taps that land on a note block, which the
    // bubble handler never sees. Tap 2 is swallowed so the first tap's
    // place/delete stands; the squish zoom engages only if it turns into a drag.
    const clickCapture = (event: Event): void => {
      if (Date.now() < suppressClickUntil) {
        event.stopPropagation();
        event.preventDefault();
      }
    };

    const downCapture = (event: PointerEvent): void => {
      if (!live.current.interactive || !live.current.ready) return;
      if (!lastTapRef.current) return;
      const at = point(event);
      if (!at) return;
      if (tryDoubleTapZoom(at.x, at.y, event.pointerId)) {
        activePointers.set(event.pointerId, at);
        suppressClickUntil = Date.now() + CLICK_GUARD_MS;
        event.stopPropagation();
        event.preventDefault();
      }
    };

    const down = (event: PointerEvent): void => {
      const target = event.target as HTMLElement | null;
      const overNote = Boolean(
        target?.closest?.(
          '[data-testid="note-block"],[data-testid="note-resize-handle"],[aria-label="drag to change length"]',
        ),
      );
      const at = point(event);
      if (!at) return;

      if (overNote) {
        // the note block handles this tap itself — remember it anyway so the
        // next tap inside the window pairs with it (double-tap delete)
        const cell = live.current.cellAt(at.x, at.y);
        lastTapRef.current = { at: Date.now(), x: at.x, y: at.y, pitch: cell.pitch };
        return;
      }

      activePointers.set(event.pointerId, at);

      if (activePointers.size === 2 && live.current.onZoomAt) {
        press.current = null;
        squishZoomRef.current = null;
        setBand(null);
        const [p1, p2] = [...activePointers.values()];
        const dist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        const midX = (p1.x + p2.x) / 2;
        pinchSession = {
          startDist: dist,
          startVisible: live.current.visible,
          anchorRatio: live.current.width > 0 ? midX / live.current.width : 0.5,
        };
        return;
      }

      if (press.current || squishZoomRef.current) return;
      beginPress(at.x, at.y, event.pointerId);
      if (press.current) {
        const cell = live.current.cellAt(at.x, at.y);
        lastTapRef.current = { at: Date.now(), x: at.x, y: at.y, pitch: cell.pitch };
      }
    };
    const move = (event: PointerEvent): void => {
      const at = point(event);
      if (at && activePointers.has(event.pointerId)) {
        activePointers.set(event.pointerId, at);
      }
      if (pinchSession && activePointers.size >= 2) {
        const [p1, p2] = [...activePointers.values()];
        const dist = Math.max(12, Math.hypot(p2.x - p1.x, p2.y - p1.y));
        live.current.onZoomAt?.(
          pinchSession.startVisible * (pinchSession.startDist / dist),
          pinchSession.anchorRatio,
        );
        return;
      }
      const activeId = squishZoomRef.current?.pointerId ?? press.current?.pointerId;
      if (!press.current && !squishZoomRef.current) return;
      if (activeId !== undefined && event.pointerId !== activeId) return;
      if (at) trackPress(at.x, at.y);
    };
    const up = (event: PointerEvent): void => {
      activePointers.delete(event.pointerId);
      if (activePointers.size < 2) pinchSession = null;
      const activeId = squishZoomRef.current?.pointerId ?? press.current?.pointerId;
      if (!press.current && !squishZoomRef.current) return;
      if (activeId !== undefined && event.pointerId !== activeId) return;
      endPress();
    };
    const onWheel = (event: WheelEvent): void => {
      if (!(event.ctrlKey || event.metaKey || event.altKey) || !live.current.onZoomAt) return;
      event.preventDefault();
      const box = node.getBoundingClientRect?.();
      const anchor = box && box.width > 0 ? (event.clientX - box.left) / box.width : 0.5;
      const factor = Math.pow(2, event.deltaY / 180);
      live.current.onZoomAt(live.current.visible * factor, anchor);
    };
    const cancelAll = (): void => {
      activePointers.clear();
      pinchSession = null;
      squishZoomRef.current = null;
      if (!press.current) return;
      press.current = null;
      setBand(null);
    };

    node.addEventListener("pointerdown", downCapture, true);
    node.addEventListener("click", clickCapture, true);
    node.addEventListener("pointerdown", down);
    (node as unknown as HTMLElement).addEventListener?.("wheel", onWheel, { passive: false });
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("blur", cancelAll);
    return () => {
      node.removeEventListener?.("pointerdown", downCapture, true);
      node.removeEventListener?.("click", clickCapture, true);
      node.removeEventListener?.("pointerdown", down);
      (node as unknown as HTMLElement).removeEventListener?.("wheel", onWheel);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("blur", cancelAll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const highlighted = new Set(highlightPcs.map((pc) => pitchClass(pc)));
  const { beatEvery, barEvery } = measurePlan(resolution);
  const halfBeat = Math.max(1, Math.floor(beatEvery / 2));
  const subStride = stepW >= 4.2 ? 1 : stepW >= 2.2 ? 2 : 4;

  return (
    <View style={styles.wrap}>
      {/* Dedicated Logic Pro top timeline bar/beat ruler — tap or drag to relocate playhead */}
      {!hideRuler ? (
        <View
          testID="timeline-ruler"
          style={[
            styles.ruler,
            Platform.OS === "web" && onSeek
              ? ({ cursor: "pointer", touchAction: "none" } as unknown as ViewStyle)
              : undefined,
          ]}
          {...(Platform.OS === "web" && onSeek
            ? ({
                onPointerDown: (e: {
                  currentTarget: { getBoundingClientRect: () => { left: number; width: number } };
                  clientX: number;
                }) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  if (box.width <= 0) return;
                  const ratio = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
                  onSeek(viewStart + ratio * safeVisible);
                },
              } as Record<string, unknown>)
            : {})}
        >
          {size.width > 0 &&
            Array.from({ length: safeVisible + 1 }, (_, column) => {
              const absolute = viewStart + column;
              const isBar = absolute % barEvery === 0;
              const isBeat = !isBar && absolute % beatEvery === 0;
              if (!isBar && !isBeat) return null;
              const x = Math.min(divisionX(column), Math.max(0, size.width - 1));
              if (isBar && absolute < steps) {
                const measureNumber = Math.floor(absolute / barEvery) + 1;
                const beatInBar = Math.floor((absolute % barEvery) / beatEvery) + 1;
                return (
                  <React.Fragment key={`r-${absolute}`}>
                    <View style={[styles.rulerBarTick, { left: x }]} />
                    <Text style={[styles.rulerBarText, { left: x + 5 }]}>
                      {measureNumber}
                      {beatInBar > 1 ? `.${beatInBar}` : ""}
                    </Text>
                  </React.Fragment>
                );
              }
              if (isBeat) {
                const measureNumber = Math.floor(absolute / barEvery) + 1;
                const beatNumber = Math.floor((absolute % barEvery) / beatEvery) + 1;
                const showBeatLabel = stepW * beatEvery >= 52;
                return (
                  <React.Fragment key={`rb-${absolute}`}>
                    <View style={[styles.rulerBeatTick, { left: x }]} />
                    {showBeatLabel ? (
                      <Text style={[styles.rulerBeatText, { left: x + 4 }]}>
                        {measureNumber}.{beatNumber}
                      </Text>
                    ) : null}
                  </React.Fragment>
                );
              }
              return null;
            })}
        </View>
      ) : null}

      <View
        ref={ref}
        testID="staff-canvas"
        style={[
          styles.canvas,
          Platform.OS === "web"
            ? ({ touchAction: "none", userSelect: "none" } as unknown as ViewStyle)
            : undefined,
        ]}
        onLayout={onLayout}
      >
        <Pressable
          disabled={!interactive}
          onStartShouldSetResponder={() => Platform.OS !== "web" && interactive}
          onMoveShouldSetResponder={() => Platform.OS !== "web" && interactive}
          onResponderGrant={handleGrant}
          onResponderMove={handleMove}
          onResponderRelease={handleRelease}
          onResponderTerminate={handleRelease}
          style={StyleSheet.absoluteFill}
        />

        {/* Neutral evenly spaced Logic DAW Piano Roll chromatic lanes */}
        {bands.map((rowBand, index) => {
          const midi = notes[notes.length - 1 - index];
          if (typeof midi !== "number") return null;
          const black = isBlackKey(midi);
          const isOctaveC = midi % 12 === 0;
          const isChordTone = highlighted.has(pitchClass(midi));
          const isLivePitch = livePitch !== null && midi === livePitch;

          return (
            <View
              key={`lane-${midi}`}
              testID={isLivePitch ? "live-pitch-lane" : undefined}
              pointerEvents="none"
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: snap(rowBand.top),
                height: rowBand.height,
                backgroundColor: isLivePitch
                  ? "rgba(255,190,122,0.14)"
                  : black
                    ? "#141a21"
                    : "#1f2731",
                borderBottomWidth: 1,
                borderBottomColor: isLivePitch
                  ? "rgba(255,196,132,0.65)"
                  : isOctaveC
                    ? "rgba(184,245,255,0.25)"
                    : "rgba(148,188,204,0.12)",
              }}
            >
              {isLivePitch ? (
                <View
                  style={[
                    {
                      position: "absolute",
                      left: 0,
                      right: 0,
                      top: 0,
                      bottom: 0,
                      borderTopWidth: 1,
                      borderTopColor: "rgba(255,214,168,0.55)",
                      backgroundColor: "rgba(255,180,108,0.10)",
                    },
                    Platform.OS === "web"
                      ? ({
                          boxShadow: "inset 0 0 12px rgba(255,186,112,0.35)",
                        } as unknown as ViewStyle)
                      : undefined,
                  ]}
                />
              ) : null}
              {isChordTone ? (
                <View
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    top: 0,
                    bottom: 0,
                    backgroundColor: "rgba(111,180,206,0.035)",
                  }}
                />
              ) : null}
            </View>
          );
        })}

        {/* Three-tier Logic DAW vertical time grid: Bar (glowing cyan) > Beat > Subdivision */}
        {size.width > 0 &&
          Array.from({ length: safeVisible + 1 }, (_, column) => {
            const absolute = viewStart + column;
            const isBar = absolute % barEvery === 0;
            const isBeat = !isBar && absolute % beatEvery === 0;
            const isHalfBeat = !isBar && !isBeat && absolute % halfBeat === 0;
            const isSub = !isBar && !isBeat && !isHalfBeat && absolute % subStride === 0;
            if (!isBar && !isBeat && !isHalfBeat && !isSub) return null;

            const x = Math.min(divisionX(column), Math.max(0, size.width - 1));

            if (!isBar) {
              const lineColor = isBeat
                ? "rgba(182,224,238,0.28)"
                : isHalfBeat
                  ? "rgba(160,206,224,0.09)"
                  : "rgba(148,194,212,0.045)";
              return (
                <View
                  key={`div-${absolute}`}
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    left: x,
                    top: 0,
                    bottom: 0,
                    width: 1,
                    backgroundColor: lineColor,
                  }}
                />
              );
            }

            const webCyanGlow: ViewStyle | undefined =
              Platform.OS === "web"
                ? ({
                    boxShadow:
                      "0 0 6px rgba(126,238,255,0.75), 0 0 14px rgba(34,211,238,0.34)",
                  } as unknown as ViewStyle)
                : undefined;

            return (
              <View
                key={`div-${absolute}`}
                pointerEvents="none"
                style={{ position: "absolute", left: x - 3, top: 0, bottom: 0, width: 7 }}
              >
                <View
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    bottom: 0,
                    width: 7,
                    backgroundColor: colors.barGlowFar,
                  }}
                />
                <View
                  style={[
                    {
                      position: "absolute",
                      left: 3,
                      top: 0,
                      bottom: 0,
                      width: 1.5,
                      backgroundColor: colors.barCore,
                    },
                    webCyanGlow,
                  ]}
                />
              </View>
            );
          })}

        {band ? (
          <View
            testID="selection-wrangler"
            pointerEvents="none"
            style={{
              position: "absolute",
              left: band.x0,
              top: band.y0,
              width: Math.max(1, band.x1 - band.x0),
              height: Math.max(1, band.y1 - band.y0),
              borderRadius: 3,
              borderWidth: 1.5,
              borderColor: "#9beeff",
              backgroundColor: "rgba(126,238,255,0.13)",
              zIndex: 30,
            }}
          />
        ) : null}

        {stepW > 0 &&
          pattern.map((note) => {
            if (note.step + note.length <= viewStart || note.step >= viewEnd) return null;
            const box = boxFor(note.pitch, note.step, note.length);
            if (!box) return null;
            const isSelected = selected.some(
              (hit) => hit.pitch === note.pitch && hit.step === note.step,
            );

            return (
              <NoteBlock
                key={`note-${note.pitch}-${note.step}`}
                note={note}
                box={box}
                selected={isSelected && !treeMode}
                defaultVolume={defaultVolume}
                interactive={interactive && !treeMode}
                windowLow={notes[0] ?? windowStart}
                windowHigh={notes[notes.length - 1] ?? windowStart + 12}
                groupPreviewDelta={selected.length > 1 ? groupPreviewDelta : null}
                onDragPreview={selected.length > 1 ? setGroupPreviewDelta : undefined}
                boxFor={boxFor}
                cellAt={cellAt}
                canvasRef={ref}
                viewStart={viewStart}
                stepWidth={stepW}
                steps={steps}
                onSelect={(n) => (onTapNote ? onTapNote(n) : onSelect([n]))}
                onHold={onHoldNote}
                onResize={onResize}
                onMove={onMove}
              />
            );
          })}

        {stepW > 0 &&
          variationNotes.map((note) => {
            if (note.step + note.length <= viewStart || note.step >= viewEnd) return null;
            // parked in the lower half of the lane so the blue original stays visible
            const box = boxFor(note.pitch, note.step, note.length, true);
            if (!box) return null;

            return (
              <NoteBlock
                key={`var-${note.pitch}-${note.step}`}
                note={note}
                box={box}
                selected={false}
                variation
                interactive={false}
                boxFor={(p, s, l) => boxFor(p, s, l, true)}
                cellAt={cellAt}
                canvasRef={ref}
                viewStart={viewStart}
                stepWidth={stepW}
                steps={steps}
                onSelect={() => {}}
                onHold={() => {}}
                onResize={() => {}}
                onMove={() => {}}
              />
            );
          })}

        {stepW > 0 &&
          liveNotes.map((note) => {
            if (note.step + note.length <= viewStart || note.step >= viewEnd) return null;
            const box = boxFor(note.pitch, note.step, note.length);
            if (!box) return null;

            return (
              <NoteBlock
                key={`live-${note.pitch}-${note.step}`}
                note={note}
                box={box}
                selected={false}
                live
                interactive={false}
                boxFor={boxFor}
                cellAt={cellAt}
                canvasRef={ref}
                viewStart={viewStart}
                stepWidth={stepW}
                steps={steps}
                onSelect={() => {}}
                onHold={() => {}}
                onResize={() => {}}
                onMove={() => {}}
              />
            );
          })}
      </View>

      {!hideClear ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="clear the note grid"
          disabled={!canClear}
          onPress={onClear}
          style={({ pressed }) => [
            styles.clearButton,
            !canClear && styles.clearButtonOff,
            pressed && canClear && styles.pressed,
          ]}
        >
          <Text style={[styles.clearText, !canClear && styles.clearTextOff]}>clear</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    overflow: "hidden",
  },
  ruler: {
    height: RULER_HEIGHT,
    backgroundColor: "#12171e",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(154,192,208,0.22)",
    overflow: "hidden",
  },
  rulerBarTick: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 1.5,
    backgroundColor: colors.barCore,
    opacity: 0.85,
  },
  rulerBarText: {
    position: "absolute",
    top: 3,
    color: "#d4f7ff",
    fontSize: 9,
    lineHeight: 12,
    fontFamily: font.mono,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  rulerBeatTick: {
    position: "absolute",
    bottom: 0,
    height: 6,
    width: 1,
    backgroundColor: "rgba(182,224,238,0.42)",
  },
  rulerBeatText: {
    position: "absolute",
    top: 4,
    color: "rgba(176,208,220,0.62)",
    fontSize: 7.8,
    lineHeight: 10,
    fontFamily: font.mono,
  },
  canvas: {
    flex: 1,
    backgroundColor: "#171e26",
  },
  clearButton: {
    position: "absolute",
    right: 8,
    bottom: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#46525a",
    backgroundColor: "rgba(22,28,33,0.92)",
    zIndex: 22,
  },
  clearButtonOff: {
    opacity: 0.34,
    borderColor: "#2c343b",
  },
  clearText: {
    color: "#e6eff2",
    fontSize: 8.5,
    letterSpacing: 1.2,
    fontFamily: font.mono,
    textTransform: "lowercase",
  },
  clearTextOff: {
    color: "#6b7d84",
  },
  pressed: {
    opacity: 0.72,
  },
});
