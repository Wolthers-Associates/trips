import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

  const setup = (ticked = 0) => {
    const seen: { peek: boolean; toPeek: () => void }[] = [];
    const ui = (n: number) => (
      <div data-pins="">
        <SupplierSheet ticked={n}>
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
    expect(sheet.className).toContain("max-[600px]:z-30");
    expect(sheet.className).not.toMatch(/(^| )(fixed|z-\d+)( |$)/);
    expect(line()).toHaveClass("hidden", "max-[600px]:flex");
    expect(sheet.querySelector("[data-sheet-handle]")!.className).toContain("min-[601px]:hidden");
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
