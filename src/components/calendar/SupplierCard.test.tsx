// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { DndContext } from "@dnd-kit/core";
import SupplierCard, { resetSupplierStatsCache } from "./SupplierCard";
import SupplierHover from "./SupplierHover";

const stats = {
  name: "EXPOCACCER",
  town: "Patrocínio",
  state: "MG",
  bagsYearAll: 12400,
  contractsYearAll: 9,
  bagsYearClients: 3200,
  contractsYearClients: 2,
  bags3yClients: 8800,
  lastVisit: "2025-03-14",
};
const year = new Intl.DateTimeFormat("en", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(new Date());

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  resetSupplierStatsCache();
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ stats }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SupplierCard", () => {
  it("shows the host, the numbers and the footer in order", async () => {
    render(<SupplierCard companyId="c1" tripKey="K" host={{ name: "João Silva", role: "Quality" }} />);
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(screen.getByText("João Silva (Quality)")).toBeTruthy();
    await screen.findByText("EXPOCACCER");
    // The trade name only, never the legal name (Daniel, 6 Dec: "show only fantasy name, always").
    expect(screen.getByText("Patrocínio, MG")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Cooperativa/);
    expect(screen.getByText("Hosted by")).toBeTruthy();
    expect(screen.getByText(`${year}, all clients`).nextSibling?.textContent).toBe("12,400 bags · 9 contracts");
    expect(screen.getByText(`${year}, this client`).nextSibling?.textContent).toBe("3,200 bags · 2 contracts");
    expect(screen.getByText("3 years, this client").nextSibling?.textContent).toBe("8,800 bags");
    expect(screen.getByText("Last visit").nextSibling?.textContent).toBe("Mar 2025");
    expect(screen.getByText("Staff only · from sys contracts")).toBeTruthy();
    const text = document.body.textContent ?? "";
    const order = ["EXPOCACCER", "Hosted by", `${year}, all clients`, `${year}, this client`, "3 years, this client", "Last visit", "Staff only"].map((t) => text.indexOf(t));
    expect(order.every((n) => n >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(fetchMock).toHaveBeenCalledWith("/api/suppliers/c1/stats?trip=K");
  });

  it("says so when no host is chosen and the supplier was never visited", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ stats: { ...stats, lastVisit: null } }), { status: 200 }));
    render(<SupplierCard companyId="c2" tripKey="K" host={null} />);
    await screen.findByText("EXPOCACCER");
    expect(screen.getByText("No host chosen yet")).toBeTruthy();
    expect(screen.getByText("Last visit").nextSibling?.textContent).toBe("Never");
    expect(screen.getByText("Patrocínio, MG")).toBeTruthy();
  });

  it("in the visit panel: no name or town (the panel's heading gives them) and no frame, so it spans the panel", async () => {
    const { container } = render(<SupplierCard companyId="c1" tripKey="K" host={null} inPanel />);
    await screen.findByText("12,400");
    expect(screen.queryByText("EXPOCACCER")).toBeNull();
    expect(screen.queryByText("Patrocínio, MG")).toBeNull();
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).not.toMatch(/\bborder\b|\bp-3\.5\b|\brounded-xl\b/);
  });

  it("in the visit panel: the bags only, in one row of three, then the last visit", async () => {
    const { container } = render(<SupplierCard companyId="c1" tripKey="K" host={null} inPanel />);
    await screen.findByText("12,400");
    const cells = [...container.querySelectorAll("[data-figures] > div")].map((c) => c.textContent);
    expect(cells).toEqual([`${year}all clients12,400`, `${year}this client3,200`, "3 yearsthis client8,800"]);
    // No contract counts and no long list of figures.
    expect(document.body.textContent).not.toMatch(/contract/);
    expect(screen.queryByText(`${year}, all clients`)).toBeNull();
    expect(document.body.textContent).toMatch(/Last visit: Mar 2025 · Staff only/);
  });

  it("in the visit panel: a million bags or more shortens to 1.2M", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ stats: { ...stats, bagsYearAll: 1_234_567 } }), { status: 200 }));
    render(<SupplierCard companyId="c3" tripKey="K" host={null} inPanel />);
    expect((await screen.findByText("1.2M")).title).toBe("1,234,567 bags");
  });

  it("on its own: framed, with the name and town", async () => {
    const { container } = render(<SupplierCard companyId="c1" tripKey="K" host={null} />);
    await screen.findByText("EXPOCACCER");
    expect((container.firstElementChild as HTMLElement).className).toMatch(/\bborder\b/);
  });

  it("shows an error line when the numbers can't be loaded", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 500 }));
    render(<SupplierCard companyId="c3" tripKey="K" host={null} />);
    expect(await screen.findByText("Couldn't load the numbers.")).toBeTruthy();
  });

  it("shows the host picker in place of the host line when given one", async () => {
    render(<SupplierCard companyId="c1" tripKey="K" host={null} hostPicker={<select aria-label="Hosted by" />} />);
    expect(screen.getByText("Hosted by")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Hosted by" })).toBeTruthy();
    expect(screen.queryByText("No host chosen yet")).toBeNull();
    await screen.findByText("EXPOCACCER");
  });

  it("fetches once for two cards of the same company", async () => {
    render(
      <>
        <SupplierCard companyId="c1" tripKey="K" host={null} />
        <SupplierCard companyId="c1" tripKey="K" host={null} />
      </>,
    );
    await screen.findAllByText("EXPOCACCER");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("SupplierHover", () => {
  it("opens after 200 ms on pointer enter and closes on leave and Escape", async () => {
    vi.useFakeTimers();
    render(
      <DndContext>
        <SupplierHover companyId="c1" tripKey="K" host={null}>
          <div data-testid="row">row</div>
        </SupplierHover>
      </DndContext>,
    );
    const row = screen.getByTestId("row");
    fireEvent.pointerEnter(row, { pointerType: "mouse" });
    act(() => { vi.advanceTimersByTime(150); });
    expect(screen.queryByText("Staff only · from sys contracts")).toBeNull();
    act(() => { vi.advanceTimersByTime(60); });
    expect(screen.getByText("Staff only · from sys contracts")).toBeTruthy();
    fireEvent.pointerLeave(row);
    expect(screen.queryByText("Staff only · from sys contracts")).toBeNull();
    fireEvent.pointerEnter(row, { pointerType: "mouse" });
    act(() => { vi.advanceTimersByTime(210); });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Staff only · from sys contracts")).toBeNull();
  });

  it("toggles from the info button when touchButton is set", () => {
    render(
      <DndContext>
        <SupplierHover companyId="c1" tripKey="K" host={null} touchButton>
          <div>row</div>
        </SupplierHover>
      </DndContext>,
    );
    const btn = screen.getByRole("button", { name: "Supplier details" });
    fireEvent.click(btn);
    expect(screen.getByText("Staff only · from sys contracts")).toBeTruthy();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByText("Staff only · from sys contracts")).toBeNull();
  });

  it("toggles closed on touch: the pointer leaving before the click does not close then reopen it", () => {
    render(
      <DndContext>
        <SupplierHover companyId="c1" tripKey="K" host={null} touchButton>
          <div>row</div>
        </SupplierHover>
      </DndContext>,
    );
    const btn = screen.getByRole("button", { name: "Supplier details" });
    fireEvent.click(btn);
    expect(screen.getByText("Staff only · from sys contracts")).toBeTruthy();
    const leave = createEvent.pointerLeave(btn);
    Object.defineProperty(leave, "pointerType", { value: "touch" });
    fireEvent(btn, leave);
    expect(screen.getByText("Staff only · from sys contracts")).toBeTruthy();
    fireEvent.click(btn);
    expect(screen.queryByText("Staff only · from sys contracts")).toBeNull();
  });

  it("a tap's focus does not open the card", () => {
    vi.useFakeTimers();
    render(
      <DndContext>
        <SupplierHover companyId="c1" tripKey="K" host={null}>
          <button data-testid="row">row</button>
        </SupplierHover>
      </DndContext>,
    );
    const matches = vi.spyOn(Element.prototype, "matches").mockReturnValue(false);
    fireEvent.focus(screen.getByTestId("row"));
    act(() => { vi.advanceTimersByTime(300); });
    expect(screen.queryByText("Staff only · from sys contracts")).toBeNull();
    matches.mockRestore();
  });

  it("re-fits the card to the window when its height changes while open", () => {
    let trigger: () => void = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      constructor(cb: () => void) { trigger = cb; }
      observe() {}
      disconnect = disconnect;
    });
    let height = 100;
    const h = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => height);
    const inner = Object.getOwnPropertyDescriptor(window, "innerHeight");
    Object.defineProperty(window, "innerHeight", { value: 700, configurable: true });
    const { unmount } = render(
      <DndContext>
        <SupplierHover companyId="c1" tripKey="K" host={null} touchButton>
          <div>row</div>
        </SupplierHover>
      </DndContext>,
    );
    // jsdom rects are all zero, so give the anchor a spot near the bottom.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ top: 350, bottom: 380, left: 10, right: 100, width: 90, height: 30, x: 10, y: 350, toJSON() {} });
    fireEvent.click(screen.getByRole("button", { name: "Supplier details" }));
    const box = () => document.body.querySelector<HTMLElement>(".fixed.z-50")!;
    expect(box().style.top).toBe("350px");
    height = 400;
    act(() => trigger());
    expect(box().style.top).toBe("292px");
    unmount();
    expect(disconnect).toHaveBeenCalled();
    h.mockRestore();
    if (inner) Object.defineProperty(window, "innerHeight", inner);
  });

  describe("pinned", () => {
    const FOOT = "Staff only · from sys contracts";
    const mm = (matches: boolean) =>
      vi.stubGlobal("matchMedia", () => ({ matches, addEventListener() {}, removeEventListener() {} }));
    const rect = (top: number) => ({ top, bottom: top + 30, left: 10, right: 100, width: 90, height: 30, x: 10, y: top, toJSON() {} });
    const ui = (pinned: boolean) => (
      <DndContext>
        <SupplierHover companyId="c1" tripKey="K" host={null} pinned={pinned} hostSlot={<button>pick</button>}>
          <div data-testid="row">row</div>
        </SupplierHover>
      </DndContext>
    );

    it("pinned shows the card at once, with the host slot, and it takes clicks", async () => {
      mm(true);
      render(ui(true));
      expect(screen.getByText(FOOT)).toBeTruthy();
      const btn = screen.getByRole("button", { name: "pick" });
      expect(btn.closest(".pointer-events-none")).toBeNull();
      await screen.findByText("EXPOCACCER");
    });

    it("pinned stays open on pointer leave, outside pointer-down and Escape", async () => {
      mm(true);
      render(ui(true));
      fireEvent.pointerLeave(screen.getByTestId("row"), { pointerType: "mouse" });
      fireEvent.pointerDown(document.body);
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.getByText(FOOT)).toBeTruthy();
      await screen.findByText("EXPOCACCER");
    });

    it("un-pinning closes the card", async () => {
      mm(true);
      const { rerender } = render(ui(true));
      expect(screen.getByText(FOOT)).toBeTruthy();
      rerender(ui(false));
      expect(screen.queryByText(FOOT)).toBeNull();
      await Promise.resolve();
    });

    it("pinned does nothing on a touch screen", () => {
      mm(false);
      render(ui(true));
      expect(screen.queryByText(FOOT)).toBeNull();
    });

    it("a pinned card moves with the page on scroll and resize", async () => {
      mm(true);
      const spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(rect(200));
      render(ui(true));
      const box = () => document.body.querySelector<HTMLElement>(".fixed.z-50")!;
      expect(box().style.top).toBe("200px");
      spy.mockReturnValue(rect(120));
      act(() => { fireEvent.scroll(window); });
      expect(box().style.top).toBe("120px");
      spy.mockReturnValue(rect(140));
      act(() => { fireEvent.scroll(screen.getByTestId("row")); });
      expect(box().style.top).toBe("140px");
      spy.mockReturnValue(rect(150));
      act(() => { fireEvent(window, new Event("resize")); });
      expect(box().style.top).toBe("150px");
      spy.mockRestore();
      await screen.findByText("EXPOCACCER");
    });

    it("a pinned card follows its visit after a refresh moves the block", async () => {
      mm(true);
      const spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(rect(200));
      const { rerender } = render(ui(true));
      const box = () => document.body.querySelector<HTMLElement>(".fixed.z-50")!;
      expect(box().style.top).toBe("200px");
      spy.mockReturnValue(rect(320));
      rerender(ui(true));
      expect(box().style.top).toBe("320px");
      rerender(ui(true));
      expect(box().style.top).toBe("320px");
      spy.mockRestore();
      await screen.findByText("EXPOCACCER");
    });

    it("a pinned card stays left of the visit panel", async () => {
      mm(true);
      const w = Object.getOwnPropertyDescriptor(window, "innerWidth");
      Object.defineProperty(window, "innerWidth", { value: 1440, configurable: true });
      const spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ ...rect(200), left: 1000, right: 1100 } as DOMRect);
      const box = () => document.body.querySelector<HTMLElement>(".fixed.z-50")!;
      const { unmount } = render(ui(true));
      expect(parseInt(box().style.left)).toBeLessThanOrEqual(1000 - 260 - 8);
      await screen.findByText("EXPOCACCER");
      unmount();
      vi.useFakeTimers();
      render(ui(false));
      fireEvent.pointerEnter(screen.getByTestId("row"), { pointerType: "mouse" });
      act(() => { vi.advanceTimersByTime(210); });
      expect(box().style.left).toBe("1108px");
      spy.mockRestore();
      if (w) Object.defineProperty(window, "innerWidth", w);
    });

    it("a re-place keeps a tall pinned card inside the window", async () => {
      mm(true);
      const inner = Object.getOwnPropertyDescriptor(window, "innerHeight");
      Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(400);
      const spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(rect(450) as DOMRect);
      render(ui(true));
      const box = () => document.body.querySelector<HTMLElement>(".fixed.z-50")!;
      expect(box().style.top).toBe("392px");
      spy.mockReturnValue(rect(440) as DOMRect);
      act(() => { fireEvent.scroll(window); });
      expect(parseInt(box().style.top) + 400).toBeLessThanOrEqual(800 - 8);
      spy.mockRestore();
      vi.restoreAllMocks();
      if (inner) Object.defineProperty(window, "innerHeight", inner);
      await screen.findByText("EXPOCACCER");
    });

    it("the card's root is marked so the calendar's slot menu skips it", async () => {
      mm(true);
      const seen = vi.fn();
      render(
        <div onContextMenu={(e) => seen((e.target as Element).closest("[data-supplier-info]") !== null)}>{ui(true)}</div>,
      );
      fireEvent.contextMenu(screen.getByRole("button", { name: "pick" }));
      expect(seen).toHaveBeenCalledWith(true);
      await screen.findByText("EXPOCACCER");
    });

    it("the hover card is still not clickable", async () => {
      mm(true);
      vi.useFakeTimers();
      render(ui(false));
      fireEvent.pointerEnter(screen.getByTestId("row"), { pointerType: "mouse" });
      act(() => { vi.advanceTimersByTime(210); });
      expect(screen.getByText(FOOT).closest(".pointer-events-none")).not.toBeNull();
    });
  });
});
