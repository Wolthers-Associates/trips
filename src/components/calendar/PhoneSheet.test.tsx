import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import PhoneSheet, { CLOSE_DRAG_PX } from "./PhoneSheet";

// jsdom has no PointerEvent: a MouseEvent carries clientY.
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
  }
}

describe("PhoneSheet", () => {
  const Original = window.PointerEvent;
  beforeEach(() => {
    window.PointerEvent = TestPointerEvent as unknown as typeof PointerEvent;
  });
  afterEach(() => {
    window.PointerEvent = Original;
    Object.defineProperty(window, "visualViewport", { value: undefined, configurable: true });
  });

  const setup = () => {
    const onClose = vi.fn();
    const { container } = render(
      <PhoneSheet onClose={onClose}>
        <p>Add a stop</p>
      </PhoneSheet>,
    );
    const sheet = container.querySelector<HTMLElement>("[data-phone-sheet]")!;
    const handle = container.querySelector<HTMLElement>("[data-sheet-handle]")!;
    return { onClose, sheet, handle, backdrop: container.firstElementChild as HTMLElement };
  };

  it("closes when the handle is pulled down far enough", () => {
    const { onClose, sheet, handle } = setup();
    fireEvent.pointerDown(handle, { clientY: 400 });
    fireEvent.pointerMove(handle, { clientY: 400 + CLOSE_DRAG_PX + 20 });
    // The drawer follows the finger.
    expect(sheet.style.transform).toBe(`translateY(${CLOSE_DRAG_PX + 20}px)`);
    fireEvent.pointerUp(handle, { clientY: 400 + CLOSE_DRAG_PX + 20 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("springs back after a short pull, and never moves up", () => {
    const { onClose, sheet, handle } = setup();
    fireEvent.pointerDown(handle, { clientY: 400 });
    fireEvent.pointerMove(handle, { clientY: 300 });
    expect(sheet.style.transform).toBe("");
    fireEvent.pointerMove(handle, { clientY: 430 });
    fireEvent.pointerUp(handle, { clientY: 430 });
    expect(onClose).not.toHaveBeenCalled();
    expect(sheet.style.transform).toBe("");
  });

  it("closes on a tap on the dimmed calendar above it", () => {
    const { onClose, backdrop } = setup();
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("sits on top of the on-screen keyboard", () => {
    const vv = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0 });
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    const { sheet } = setup();
    expect(sheet.style.bottom).toBe("");
    act(() => {
      vv.height = window.innerHeight - 300;
      vv.dispatchEvent(new Event("resize"));
    });
    expect(sheet.style.bottom).toBe("300px");
  });
});
