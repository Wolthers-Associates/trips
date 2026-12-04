import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useLongPress } from "./useLongPress";

const down = (pointerType = "touch", x = 10, y = 10) => ({ pointerType, clientX: x, clientY: y }) as never;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useLongPress", () => {
  it("fires after 500 ms", () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useLongPress(fn));
    result.current.handlers.onPointerDown!(down());
    act(() => { vi.advanceTimersByTime(499); });
    expect(fn).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1); });
    expect(fn).toHaveBeenCalledWith({ x: 10, y: 10 });
  });

  it("doesn't fire if the finger moves 7 px first", () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useLongPress(fn));
    result.current.handlers.onPointerDown!(down());
    result.current.handlers.onPointerMove!(down("touch", 17, 10));
    act(() => { vi.advanceTimersByTime(600); });
    expect(fn).not.toHaveBeenCalled();
  });

  it("keeps going when the finger moves within 6 px", () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useLongPress(fn));
    result.current.handlers.onPointerDown!(down());
    result.current.handlers.onPointerMove!(down("touch", 16, 10));
    act(() => { vi.advanceTimersByTime(500); });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("doesn't fire when lifted at 400 ms", () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useLongPress(fn));
    result.current.handlers.onPointerDown!(down());
    act(() => { vi.advanceTimersByTime(400); });
    result.current.handlers.onPointerUp!(down());
    act(() => { vi.advanceTimersByTime(600); });
    expect(fn).not.toHaveBeenCalled();
    expect(result.current.consumeClick()).toBe(false);
  });

  it("doesn't fire when cancelled", () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useLongPress(fn));
    result.current.handlers.onPointerDown!(down());
    result.current.handlers.onPointerCancel!(down());
    act(() => { vi.advanceTimersByTime(600); });
    expect(fn).not.toHaveBeenCalled();
  });

  it("ignores a mouse", () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useLongPress(fn));
    result.current.handlers.onPointerDown!(down("mouse"));
    act(() => { vi.advanceTimersByTime(600); });
    expect(fn).not.toHaveBeenCalled();
  });

  it("swallows exactly one click after firing", () => {
    const fn = vi.fn();
    const { result } = renderHook(() => useLongPress(fn));
    result.current.handlers.onPointerDown!(down("pen"));
    act(() => { vi.advanceTimersByTime(500); });
    expect(result.current.consumeClick()).toBe(true);
    expect(result.current.consumeClick()).toBe(false);
  });
});
