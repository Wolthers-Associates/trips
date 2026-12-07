// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import SelectionPanel from "./SelectionPanel";
import { CLOSE_DRAG_PX } from "./PhoneSheet";

// jsdom has no PointerEvent: a MouseEvent carries clientY.
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
  }
}

describe("SelectionPanel", () => {
  const Original = window.PointerEvent;
  beforeEach(() => {
    window.PointerEvent = TestPointerEvent as unknown as typeof PointerEvent;
  });
  afterEach(() => {
    cleanup();
    window.PointerEvent = Original;
    Object.defineProperty(window, "visualViewport", { value: undefined, configurable: true });
  });

  const setup = () => {
    const onClose = vi.fn();
    const { container } = render(
      <SelectionPanel label="Visit Cooxupé" onClose={onClose}>
        <p>Cooxupé</p>
      </SelectionPanel>,
    );
    const panel = screen.getByRole("dialog", { name: "Visit Cooxupé" });
    const handle = container.querySelector<HTMLElement>("[data-sheet-handle]")!;
    return { onClose, panel, handle, backdrop: container.firstElementChild as HTMLElement };
  };

  it("on a phone is a drawer up to 70% of the screen, not the whole of it", () => {
    const { panel } = setup();
    expect(panel.className).toMatch(/\bbottom-\(--kb\)/);
    expect(panel.className).toMatch(/max-h-\[min\(70dvh/);
    expect(panel.className).not.toMatch(/\btop-/);
  });

  it("closes when its handle is pulled down far enough", () => {
    const { onClose, panel, handle } = setup();
    fireEvent.pointerDown(handle, { clientY: 400 });
    fireEvent.pointerMove(handle, { clientY: 400 + CLOSE_DRAG_PX + 20 });
    expect(panel.style.transform).toBe(`translateY(${CLOSE_DRAG_PX + 20}px)`);
    fireEvent.pointerUp(handle, { clientY: 400 + CLOSE_DRAG_PX + 20 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("springs back after a short pull", () => {
    const { onClose, panel, handle } = setup();
    fireEvent.pointerDown(handle, { clientY: 400 });
    fireEvent.pointerMove(handle, { clientY: 430 });
    fireEvent.pointerUp(handle, { clientY: 430 });
    expect(onClose).not.toHaveBeenCalled();
    expect(panel.style.transform).toBe("");
  });

  it("closes on a tap on the dimmed calendar above it", () => {
    const { onClose, backdrop } = setup();
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("rides above the on-screen keyboard", () => {
    const vv = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0 });
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    const { panel } = setup();
    expect(panel.style.getPropertyValue("--kb")).toBe("0px");
    act(() => {
      vv.height = window.innerHeight - 300;
      vv.dispatchEvent(new Event("resize"));
    });
    expect(panel.style.getPropertyValue("--kb")).toBe("300px");
  });

  it("keeps its actions under the part that scrolls, so Save never needs a scroll", () => {
    render(
      <SelectionPanel label="Visit" onClose={() => {}} actions={<button>Save status</button>}>
        <p>Long content</p>
      </SelectionPanel>,
    );
    const save = screen.getByRole("button", { name: "Save status" });
    const scroller = screen.getByText("Long content").parentElement!;
    expect(scroller.className).toContain("overflow-y-auto");
    expect(scroller).not.toContainElement(save);
    expect(save.closest("[data-panel-actions]")!.className).toContain("flex-none");
  });
});
