import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { releasedSize } from "./PhoneSheet";
import SupplierSheet from "./SupplierSheet";

// jsdom has no PointerEvent: a MouseEvent carries clientY.
class TestPointerEvent extends MouseEvent {
  pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
  }
}

describe("releasedSize", () => {
  const three = ["peek", "normal", "full"] as const;
  it("goes up to the nearer of the heights above, by where the drawer was let go", () => {
    // jsdom's window is 768 high: normal is about 538, full 756.
    expect(releasedSize([...three], "peek", -100, 200, false)).toBe("normal");
    expect(releasedSize([...three], "peek", -600, 700, false)).toBe("full");
    expect(releasedSize([...three], "normal", -100, 640, false)).toBe("full");
    expect(releasedSize([...three], "full", -100, 760, false)).toBe("full");
  });
  it("comes down one height at a time, and never closes when it can't", () => {
    expect(releasedSize([...three], "full", 100, 650, false)).toBe("normal");
    expect(releasedSize([...three], "normal", 100, 430, false)).toBe("peek");
    expect(releasedSize([...three], "peek", 100, 30, false)).toBe("peek");
    expect(releasedSize(["normal", "full"], "normal", 100, 300, true)).toBe("closed");
  });
  it("leaves a short pull where it was", () => {
    expect(releasedSize([...three], "normal", -59, 600, false)).toBe("normal");
    expect(releasedSize([...three], "normal", 79, 400, false)).toBe("normal");
  });
});

describe("SupplierSheet", () => {
  const Original = window.PointerEvent;
  beforeEach(() => {
    window.PointerEvent = TestPointerEvent as unknown as typeof PointerEvent;
  });
  afterEach(() => {
    cleanup();
    window.PointerEvent = Original;
  });

  const setup = (ticked = 0, away = false) => {
    const seen: { peek: boolean; toPeek: () => void }[] = [];
    const ui = (n: number) => (
      <div data-pins="">
        <SupplierSheet ticked={n} away={away}>
          {(sheet) => {
            seen.push(sheet);
            return <p data-peek={sheet.peek ? "" : undefined}>The list</p>;
          }}
        </SupplierSheet>
      </div>
    );
    const view = render(ui(ticked));
    const sheet = view.container.querySelector<HTMLElement>("[data-supplier-sheet]")!;
    const handle = sheet.querySelector<HTMLElement>("[data-sheet-handle]")!;
    const pull = (by: number) => {
      fireEvent.pointerDown(handle, { clientY: 400 });
      fireEvent.pointerMove(handle, { clientY: 400 + by });
      fireEvent.pointerUp(handle, { clientY: 400 + by });
    };
    const last = () => seen[seen.length - 1];
    return { ...view, sheet, handle, pull, last, rerenderWith: (n: number) => view.rerender(ui(n)) };
  };
  const line = () => screen.getByRole("button", { name: /^Suggested suppliers/ });

  it("starts at the peek: the handle, the line naming the list, and what the list shows at the peek", () => {
    const { sheet, handle, last } = setup();
    expect(sheet).toHaveAttribute("data-sheet-size", "peek");
    expect(sheet.firstElementChild).toBe(handle);
    expect(line()).toHaveAttribute("aria-expanded", "false");
    expect(line()).toHaveAccessibleName("Suggested suppliers");
    expect(last().peek).toBe(true);
  });

  it("counts the ticked suppliers on the line, when there are any", () => {
    const { rerenderWith } = setup(0);
    expect(screen.queryByText("0")).toBeNull();
    rerenderWith(3);
    expect(line()).toHaveAccessibleName("Suggested suppliers 3 ticked");
  });

  it("opens to the normal height on a tap on the line, and back to the peek on another", () => {
    const { sheet, last } = setup();
    fireEvent.click(line());
    expect(sheet).toHaveAttribute("data-sheet-size", "normal");
    expect(line()).toHaveAttribute("aria-expanded", "true");
    expect(last().peek).toBe(false);
    fireEvent.click(line());
    expect(sheet).toHaveAttribute("data-sheet-size", "peek");
  });

  it("is pulled up to normal, then full, and down again to the peek, but never closes", () => {
    const { sheet, pull } = setup();
    pull(-100);
    expect(sheet).toHaveAttribute("data-sheet-size", "normal");
    pull(-100);
    expect(sheet).toHaveAttribute("data-sheet-size", "full");
    pull(100);
    expect(sheet).toHaveAttribute("data-sheet-size", "normal");
    pull(100);
    expect(sheet).toHaveAttribute("data-sheet-size", "peek");
    pull(100);
    expect(sheet).toHaveAttribute("data-sheet-size", "peek");
  });

  it("at the peek doesn't follow a pull down", () => {
    const { sheet, handle } = setup();
    fireEvent.pointerDown(handle, { clientY: 400 });
    fireEvent.pointerMove(handle, { clientY: 500 });
    expect(sheet.style.transform).toBe("");
  });

  it("shows the whole list while it's pulled up from the peek", () => {
    const { handle, last } = setup();
    fireEvent.pointerDown(handle, { clientY: 400 });
    fireEvent.pointerMove(handle, { clientY: 380 });
    expect(last().peek).toBe(false);
    fireEvent.pointerUp(handle, { clientY: 380 });
    expect(last().peek).toBe(true);
  });

  it("can be sent back to the peek by what it holds (after Plan route)", () => {
    const { sheet, last } = setup();
    fireEvent.click(line());
    act(() => last().toPeek());
    expect(sheet).toHaveAttribute("data-sheet-size", "peek");
  });

  it("is a sheet at 600px and under only, under the other sheets (z-40)", () => {
    const { sheet } = setup();
    expect(sheet.className).toContain("min-[601px]:contents");
    expect(sheet.className).toContain("max-[600px]:fixed");
    // Over the pinned title row (z-30) on its own layer, under the dragged block (LIFTED_Z) and the z-40 sheets.
    expect(sheet.className).toContain("max-[600px]:z-[35]");
    expect(sheet.className).not.toMatch(/(^| )(fixed|z-\d+)( |$)/);
    expect(line()).toHaveClass("hidden", "max-[600px]:flex");
    expect(sheet.querySelector("[data-sheet-handle]")!.className).toContain("min-[601px]:hidden");
  });

  it("a swipe up on the line opens it too, and the click that ends the swipe doesn't close it again", async () => {
    const { sheet } = setup();
    expect(line().className).toContain("touch-none");
    fireEvent.pointerDown(line(), { clientY: 400 });
    fireEvent.pointerMove(line(), { clientY: 300 });
    fireEvent.pointerUp(line(), { clientY: 300 });
    fireEvent.click(line());
    expect(sheet).toHaveAttribute("data-sheet-size", "normal");
    // Enter on the line, later, still toggles.
    await act(() => new Promise((r) => setTimeout(r, 0)));
    fireEvent.click(line());
    expect(sheet).toHaveAttribute("data-sheet-size", "peek");
    fireEvent.click(line());
    // A tap still toggles.
    fireEvent.pointerDown(line(), { clientY: 400 });
    fireEvent.pointerUp(line(), { clientY: 400 });
    fireEvent.click(line());
    expect(sheet).toHaveAttribute("data-sheet-size", "peek");
  });

  it("rides the keyboard only while something in it has focus", () => {
    const vv = Object.assign(new EventTarget(), { height: window.innerHeight - 300, offsetTop: 0 });
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    try {
      const { sheet } = setup();
      expect(sheet.style.getPropertyValue("--kb")).toBe("0px");
      fireEvent.focus(line());
      expect(sheet.style.getPropertyValue("--kb")).toBe("300px");
      fireEvent.blur(line());
      expect(sheet.style.getPropertyValue("--kb")).toBe("0px");
    } finally {
      Object.defineProperty(window, "visualViewport", { value: undefined, configurable: true });
    }
  });

  it("lets the keyboard go when the control that had focus goes away, which fires no blur", async () => {
    const vv = Object.assign(new EventTarget(), { height: window.innerHeight - 300, offsetTop: 0 });
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    try {
      const ui = (withInput: boolean) => (
        <SupplierSheet ticked={0}>{() => (withInput ? <input aria-label="Search" /> : <p>No search</p>)}</SupplierSheet>
      );
      const { container, rerender } = render(ui(true));
      const sheet = container.querySelector<HTMLElement>("[data-supplier-sheet]")!;
      act(() => screen.getByRole("textbox", { name: "Search" }).focus());
      expect(sheet.style.getPropertyValue("--kb")).toBe("300px");
      rerender(ui(false));
      await act(() => new Promise((r) => setTimeout(r, 0)));
      expect(sheet.style.getPropertyValue("--kb")).toBe("0px");
    } finally {
      Object.defineProperty(window, "visualViewport", { value: undefined, configurable: true });
    }
  });

  it("slides out of the way while a block is carried, and the hotels drop to the bottom of the screen", () => {
    const { sheet, container } = setup(0, true);
    expect(sheet).toHaveAttribute("data-away");
    expect(sheet.style.transform).toBe("translateY(100%)");
    expect(container.querySelector<HTMLElement>("[data-pins]")!.style.getPropertyValue("--peek-shown")).toBe("0");
  });

  it("keeps the last peek height while it's hidden (another view in the drawer)", () => {
    let seen: ResizeObserverCallback = () => {};
    vi.stubGlobal("ResizeObserver", class { constructor(cb: ResizeObserverCallback) { seen = cb; } observe() {} disconnect() {} });
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect");
    try {
      const { container } = setup();
      const pins = container.querySelector<HTMLElement>("[data-pins]")!;
      rect.mockReturnValue({ height: 139 } as DOMRect);
      act(() => seen([], {} as ResizeObserver));
      expect(pins.style.getPropertyValue("--peek-h")).toBe("139px");
      rect.mockReturnValue({ height: 0 } as DOMRect);
      act(() => seen([], {} as ResizeObserver));
      expect(pins.style.getPropertyValue("--peek-h")).toBe("139px");
    } finally {
      rect.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("tells the page how tall the peek is, so the hotels sit just above it and the page scrolls clear of it", () => {
    const { container, unmount } = setup();
    const pins = container.querySelector<HTMLElement>("[data-pins]")!;
    expect(pins.style.getPropertyValue("--peek-h")).toBe("0px");
    expect(pins.style.getPropertyValue("--peek-tuck")).toBe("1rem");
    unmount();
    expect(pins.style.getPropertyValue("--peek-h")).toBe("");
    expect(pins.style.getPropertyValue("--peek-tuck")).toBe("");
  });
});
