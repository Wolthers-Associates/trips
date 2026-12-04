// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { DndContext } from "@dnd-kit/core";
import SupplierCard, { resetSupplierStatsCache } from "./SupplierCard";
import SupplierHover from "./SupplierHover";

const stats = {
  name: "EXPOCACCER",
  legalName: "Cooperativa dos Cafeicultores Ltda",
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
    expect(screen.getByText("Cooperativa dos Cafeicultores Ltda · Patrocínio, MG")).toBeTruthy();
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
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ stats: { ...stats, lastVisit: null, legalName: "EXPOCACCER" } }), { status: 200 }));
    render(<SupplierCard companyId="c2" tripKey="K" host={null} />);
    await screen.findByText("EXPOCACCER");
    expect(screen.getByText("No host chosen yet")).toBeTruthy();
    expect(screen.getByText("Last visit").nextSibling?.textContent).toBe("Never");
    expect(screen.getByText("Patrocínio, MG")).toBeTruthy();
  });

  it("shows an error line when the numbers can't be loaded", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 500 }));
    render(<SupplierCard companyId="c3" tripKey="K" host={null} />);
    expect(await screen.findByText("Couldn't load the numbers.")).toBeTruthy();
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
});
