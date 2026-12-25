import { useEffect, useRef, type RefObject } from "react";
import { Platform } from "react-native";

interface Measureable {
  getBoundingClientRect?: () => { left: number; width: number };
  addEventListener?: (type: string, handler: (event: PointerEvent) => void) => void;
  removeEventListener?: (type: string, handler: (event: PointerEvent) => void) => void;
}

/**
 * Raw dragging for one node on web.
 *
 * react-native-web negotiates touch events into its responder system, so a
 * mouse drag can fire the grant and then never deliver another move — the
 * control jumps to the click point and stops. Pointer listeners on the node
 * give one continuous drag for mouse, pen and touch. Native keeps the
 * responder handlers already on the component.
 */
export function usePointerDrag(
  ref: RefObject<unknown>,
  onDrag: (clientX: number) => void,
): void {
  const onDragRef = useRef(onDrag);

  useEffect(() => {
    onDragRef.current = onDrag;
  }, [onDrag]);

  useEffect(() => {
    if (Platform.OS !== "web") return;

    const node = ref.current as Measureable | null;
    if (!node?.addEventListener || !node.getBoundingClientRect) return;

    let dragging = false;

    const move = (event: PointerEvent): void => {
      if (dragging) onDragRef.current(event.clientX);
    };
    const down = (event: PointerEvent): void => {
      dragging = true;
      onDragRef.current(event.clientX);
      const capture = node as unknown as { setPointerCapture?: (id: number) => void };
      try {
        capture.setPointerCapture?.(event.pointerId);
      } catch {
        // capture is a nicety — the window listeners carry the drag regardless
      }
      event.preventDefault();
    };
    const up = (): void => {
      dragging = false;
    };

    node.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);

    return () => {
      node.removeEventListener?.("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [ref]);
}

/**
 * Drag a ratio out of a rail: 0 at the left of the knob's travel, 1 at the
 * right. `knob` is the handle width so both ends can be reached exactly.
 */
export function useTrackDrag(
  ref: RefObject<unknown>,
  knob: number,
  onChange: (ratio: number) => void,
): void {
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  usePointerDrag(ref, (clientX: number) => {
    const node = ref.current as Measureable | null;
    const box = node?.getBoundingClientRect?.();
    if (!box || box.width <= 0) return;
    const usable = Math.max(1, box.width - knob);
    const ratio = (clientX - box.left - knob / 2) / usable;
    onChangeRef.current(Math.min(1, Math.max(0, ratio)));
  });
}
