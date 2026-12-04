// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DndContext } from "@dnd-kit/core";
import SupplierCard, { resetSupplierStatsCache } from "./SupplierCard";
import SupplierHover from "./SupplierHover";

const stats = {
  name: "EXPOCACCER",
  legalName: "Cooperativa dos Cafeicultores Ltda",
  town: "Patrocínio, MG",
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
});
