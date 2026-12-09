// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import SelectionPanel from "./SelectionPanel";
import { PointerSheet } from "./PhoneSheet";
import { besidePointer, clearOf } from "./useOpenAtPointer";

const clickAt = (x: number, y: number) =>
  document.body.dispatchEvent(new MouseEvent("pointerdown", { clientX: x, clientY: y, bubbles: true }));

const screenIs = (wide: boolean) =>
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: wide && q === "(min-width: 640px)", media: q, addEventListener() {}, removeEventListener() {} }));

const open = () => {
  render(
    <SelectionPanel label="Visit Cooxupé" onClose={() => {}}>
      <p>Cooxupé</p>
    </SelectionPanel>,
  );
  return screen.getByRole("dialog", { name: "Visit Cooxupé" });
};

describe("besidePointer", () => {
  it("opens right of the click, a little above it", () => {
    expect(besidePointer(500, 300, 320, 400, 1440, 900)).toEqual({ left: 512, top: 276 });
  });

  it("opens left of a click near the right edge", () => {
    expect(besidePointer(1300, 300, 320, 400, 1440, 900)).toEqual({ left: 968, top: 276 });
  });

  it("stays on screen near the bottom and the top", () => {
    expect(besidePointer(500, 850, 320, 400, 1440, 900).top).toBe(484);
    expect(besidePointer(500, 10, 320, 400, 1440, 900).top).toBe(16);
  });
});

describe("clearOf", () => {
  const card = { left: 520, top: 250, right: 720, bottom: 600 };

  it("leaves a panel that covers no card where it is", () => {
    expect(clearOf({ left: 100, top: 276 }, 320, 400, card, 90, 1440)).toEqual({ left: 100, top: 276 });
  });

  it("moves a panel over the visit's card to the card's right", () => {
    expect(clearOf({ left: 512, top: 276 }, 320, 400, card, 500, 1440)).toEqual({ left: 732, top: 276 });
  });

  it("moves it left of the click and the card when the right has no room", () => {
    expect(clearOf({ left: 512, top: 276 }, 320, 400, card, 500, 1000)).toEqual({ left: 168, top: 276 });
  });
});

describe("SelectionPanel beside the click", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("on a laptop opens where the click was", () => {
    screenIs(true);
    clickAt(500, 300);
    const panel = open();
    expect(panel.style.left).toBe("512px");
    expect(panel.style.top).toBe("276px");
    expect(panel.style.bottom).toBe("auto");
  });

  it("steps around the open visit's pinned card, not a supplier row's hidden details button", () => {
    screenIs(true);
    const row = document.body.appendChild(Object.assign(document.createElement("button"), { hidden: true }));
    row.setAttribute("data-supplier-info", "");
    const card = document.body.appendChild(document.createElement("div"));
    card.setAttribute("data-supplier-info", "");
    card.setAttribute("data-pinned-card", "");
    card.getBoundingClientRect = () => ({ left: 500, top: 250, right: 720, bottom: 600, width: 220, height: 350, x: 500, y: 250, toJSON() {} });
    clickAt(500, 300);
    expect(open().style.left).toBe("732px");
    row.remove();
    card.remove();
  });

  it("goes back to the bottom sheet when the window narrows to a phone's width", () => {
    screenIs(true);
    clickAt(500, 300);
    const panel = open();
    expect(panel.style.left).toBe("512px");
    screenIs(false);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(panel.style.left).toBe("");
  });

  it("on a phone stays the bottom sheet", () => {
    screenIs(false);
    clickAt(500, 300);
    expect(open().style.left).toBe("");
  });

  it("stays in its corner when no recent click opened it", () => {
    screenIs(true);
    vi.useFakeTimers({ toFake: ["Date"] });
    clickAt(500, 300);
    vi.setSystemTime(Date.now() + 5000);
    expect(open().style.left).toBe("");
  });
});

describe("PointerSheet, a hotel or restaurant panel", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  const openSheet = (at?: { x: number; y: number }) => {
    render(
      <PointerSheet label="Restaurants · Sun 13 Dec" at={at} onClose={() => {}}>
        <p>Dom na Brasa</p>
      </PointerSheet>,
    );
    return screen.getByRole("dialog", { name: "Restaurants · Sun 13 Dec" });
  };

  it("opens where the click was", () => {
    screenIs(true);
    clickAt(500, 300);
    expect(openSheet().style.left).toBe("512px");
  });

  it("opens at the click that asked for it, when it opens only after a save", () => {
    screenIs(true);
    vi.useFakeTimers({ toFake: ["Date"] });
    clickAt(900, 300);
    vi.setSystemTime(Date.now() + 5000);
    expect(openSheet({ x: 500, y: 300 }).style.left).toBe("512px");
  });

  it("on a phone stays the bottom sheet", () => {
    screenIs(false);
    expect(openSheet({ x: 500, y: 300 }).style.left).toBe("");
  });
});
