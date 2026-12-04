import { useCallback, useEffect, useRef } from "react";

type Handlers = Pick<React.DOMAttributes<Element>, "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel">;

// Touch / pen long press. After it fires, the click that follows the lift is swallowed once via consumeClick().
export function useLongPress(
  onLongPress: (at: { x: number; y: number }) => void,
  opts: { ms?: number; slop?: number } = {},
): { handlers: Handlers; consumeClick: () => boolean } {
  const { ms = 500, slop = 6 } = opts;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cb = useRef(onLongPress);
  useEffect(() => {
    cb.current = onLongPress;
  });

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  }, []);
  useEffect(() => clear, [clear]);

  const handlers: Handlers = {
    onPointerDown: (e) => {
      clear();
      fired.current = false;
      if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
      const at = { x: e.clientX, y: e.clientY };
      origin.current = at;
      timer.current = setTimeout(() => {
        timer.current = null;
        origin.current = null;
        fired.current = true;
        cb.current(at);
      }, ms);
    },
    onPointerMove: (e) => {
      const o = origin.current;
      if (!o) return;
      if (Math.hypot(e.clientX - o.x, e.clientY - o.y) > slop) clear();
    },
    onPointerUp: clear,
    onPointerCancel: clear,
  };

  const consumeClick = useCallback(() => {
    const was = fired.current;
    fired.current = false;
    return was;
  }, []);

  return { handlers, consumeClick };
}
