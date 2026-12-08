import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import PhoneSheet, { CLOSE_DRAG_PX, FULL_HEIGHT, GROW_DRAG_PX } from "./PhoneSheet";

// jsdom has no PointerEvent: a MouseEvent carries clientY.
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
  }
}

// Down on the handle at 400, moved by `by` (up is negative), and let go there.
function pull(handle: HTMLElement, by: number) {
  fireEvent.pointerDown(handle, { clientY: 400 });
  fireEvent.pointerMove(handle, { clientY: 400 + by });
  fireEvent.pointerUp(handle, { clientY: 400 + by });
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

  it("springs back after a short pull either way", () => {
    const { onClose, sheet, handle } = setup();
    fireEvent.pointerDown(handle, { clientY: 400 });
    fireEvent.pointerMove(handle, { clientY: 430 });
    fireEvent.pointerUp(handle, { clientY: 430 });
    fireEvent.pointerDown(handle, { clientY: 400 });
    fireEvent.pointerMove(handle, { clientY: 400 - GROW_DRAG_PX + 10 });
    fireEvent.pointerUp(handle, { clientY: 400 - GROW_DRAG_PX + 10 });
    expect(onClose).not.toHaveBeenCalled();
    expect(sheet.style.transform).toBe("");
    expect(sheet).toHaveAttribute("data-sheet-size", "normal");
    expect(sheet.style.getPropertyValue("--sheet-h")).toBe("");
  });

  it("grows with the finger going up, up to the full height", () => {
    const { sheet, handle } = setup();
    fireEvent.pointerDown(handle, { clientY: 400 });
    fireEvent.pointerMove(handle, { clientY: 370 });
    expect(sheet.style.transform).toBe("");
    expect(sheet.style.getPropertyValue("--sheet-h")).toBe(`min(30px, ${FULL_HEIGHT})`);
    expect(sheet.style.getPropertyValue("--sheet-max")).toBe(FULL_HEIGHT);
  });

  it("goes full height when pulled up far enough", () => {
    const { onClose, sheet, handle } = setup();
    pull(handle, -100);
    expect(onClose).not.toHaveBeenCalled();
    expect(sheet).toHaveAttribute("data-sheet-size", "full");
    expect(sheet.style.getPropertyValue("--sheet-h")).toBe(FULL_HEIGHT);
    expect(sheet.style.getPropertyValue("--sheet-max")).toBe(FULL_HEIGHT);
  });

  it("from full height, a pull down goes back to the normal height and stays open", () => {
    const { onClose, sheet, handle } = setup();
    pull(handle, -100);
    pull(handle, 100);
    expect(onClose).not.toHaveBeenCalled();
    expect(sheet).toHaveAttribute("data-sheet-size", "normal");
    expect(sheet.style.getPropertyValue("--sheet-h")).toBe("");
    pull(handle, 100);
    expect(onClose).toHaveBeenCalledTimes(1);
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
