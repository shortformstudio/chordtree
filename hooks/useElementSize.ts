import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, View, type LayoutChangeEvent } from "react-native";

export interface ElementSize {
  width: number;
  height: number;
}

const EMPTY: ElementSize = { width: 0, height: 0 };

function same(a: ElementSize, b: ElementSize): boolean {
  return Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;
}

/**
 * Sizes a surface with onLayout on native and with a direct DOM read on web.
 *
 * react-native-web's first ResizeObserver pass can land before the node is
 * laid out, which leaves an onLayout-only surface at zero width. Reading the
 * box after paint covers that first frame, and the resize listeners keep the
 * staff honest through rotation.
 */
export function useElementSize() {
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [size, setSize] = useState<ElementSize>(EMPTY);

  const apply = useCallback((width: number, height: number) => {
    if (width <= 0 || height <= 0) return;
    setSize((previous) =>
      same(previous, { width, height }) ? previous : { width, height },
    );
  }, []);

  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      apply(width, height);
    },
    [apply],
  );

  useEffect(() => {
    if (Platform.OS !== "web") return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const measure = (): void => {
      if (cancelled) return;
      const node = ref.current as unknown as {
        getBoundingClientRect?: () => { width: number; height: number };
      } | null;
      const rect = node?.getBoundingClientRect?.();
      if (rect) apply(rect.width, rect.height);
    };

    // the first frame has no box yet; two passes catch the settled layout
    timer = setTimeout(() => {
      measure();
      timer = setTimeout(measure, 64);
    }, 0);

    const onResize = (): void => measure();
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, [apply]);

  return { ref, size, onLayout };
}
