import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const addBlockAction = vi.fn();
const searchPlacesTextAction = vi.fn();
const updateBlockAction = vi.fn();
const addVisitAction = vi.fn();
const setOvernightAction = vi.fn();
const setFarmNightAction = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/trips/[key]/block-actions", () => ({
  addBlockAction: (...a: unknown[]) => addBlockAction(...a),
  updateBlockAction: (...a: unknown[]) => updateBlockAction(...a),
  searchPlacesTextAction: (...a: unknown[]) => searchPlacesTextAction(...a),
}));
vi.mock("@/app/trips/[key]/company-actions", () => ({ createCompanyAction: vi.fn(), createSiteAction: vi.fn() }));
vi.mock("@/app/trips/[key]/actions", () => ({
  addVisitAction: (...a: unknown[]) => addVisitAction(...a),
  setOvernightAction: (...a: unknown[]) => setOvernightAction(...a),
  setFarmNightAction: (...a: unknown[]) => setFarmNightAction(...a),
}));

import FindPlacePanel, { type FindPurpose } from "./FindPlacePanel";
import type { FarmChoice } from "@/lib/trips/farm-night";

const hit = { placeId: "p1", name: "Tivoli São Paulo", address: "Al. Santos 1437", lat: -23.5, lng: -46.6, rating: 4.5, ratingCount: 100, town: "São Paulo" };

function renderPanel(purpose: FindPurpose, onDone = vi.fn(), children?: React.ReactNode, farms?: FarmChoice[]) {
  render(<FindPlacePanel tripKey="K" purpose={purpose} adults={2} farms={farms} onDone={onDone} >{children}</FindPlacePanel>);
  return onDone;
}
const add: FindPurpose = { kind: "add", block: "start", day: "2026-12-14", startMin: 300 };

async function type(value: string, ms = 300) {
  fireEvent.change(screen.getByRole("textbox"), { target: { value } });
  await act(async () => { vi.advanceTimersByTime(ms); });
}

const groupsOf = (companies: { id: string; name: string; [k: string]: unknown }[]) => ({ companies, groups: companies.map((c) => ({ key: `id:${c.id}`, label: c.name, offices: [c] })) });

describe("FindPlacePanel", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    searchPlacesTextAction.mockResolvedValue({ ok: true, value: [hit] });
    addBlockAction.mockResolvedValue({ ok: true, value: { id: "n1", title: "Pick up · Tivoli São Paulo" } });
    addVisitAction.mockResolvedValue({ ok: true });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("puts the cursor in the search box when it opens", () => {
    renderPanel(add);
    expect(document.activeElement).toBe(screen.getByRole("textbox"));
  });

  it("waits 300 ms and 3 letters before searching", async () => {
    renderPanel(add);
    await type("ti");
    expect(searchPlacesTextAction).not.toHaveBeenCalled();
    await type("tiv", 299);
    expect(searchPlacesTextAction).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(searchPlacesTextAction).toHaveBeenCalledTimes(1);
    expect(searchPlacesTextAction).toHaveBeenCalledWith("K", "tiv", { lodging: true, day: "2026-12-14", afterItemId: undefined });
    await type("tivo", 100);
    await type("tivol", 100);
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(searchPlacesTextAction).toHaveBeenCalledTimes(2);
  });

  it("shows the nearby hotels until you type", () => {
    renderPanel({ kind: "hotel", day: "2026-12-13", groupId: "g1" }, vi.fn(), <p>Nearby hotel list</p>);
    expect(screen.getByText("Nearby hotel list")).toBeTruthy();
    expect(screen.getByRole("heading").textContent).toBe("Hotel for this night · Sun 13 Dec");
  });

  describe("a night at a farm house", () => {
    const night: FindPurpose = { kind: "hotel", day: "2026-12-14", groupId: "g1" };
    beforeEach(() => setFarmNightAction.mockResolvedValue({ ok: true }));

    it("lists the day's farms on the Farm house tab, and picks one", async () => {
      const onDone = renderPanel(night, vi.fn(), <p>Nearby hotel list</p>, [{ companyId: "c9", name: "Fazenda Sertãozinho", note: "Visited this day" }]);
      fireEvent.click(screen.getByRole("tab", { name: "Farm house" }));
      expect(screen.queryByText("Nearby hotel list")).toBeNull();
      expect(screen.getByText("Visited this day")).toBeTruthy();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Fazenda Sertãozinho/ })); });
      await vi.waitFor(() => expect(setFarmNightAction).toHaveBeenCalledWith("K", "g1", "2026-12-14", "c9", expect.any(String)));
      await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith(null));
    });

    it("searches companies for a farm not on the trip", async () => {
      global.fetch = vi.fn(async () => ({ json: async () => groupsOf([{ id: "c1", name: "Fazenda Ltda", fantasyName: "Fazenda Sol", city: "Franca", state: "SP", country: "Brazil", address: null }]) })) as unknown as typeof fetch;
      renderPanel(night);
      fireEvent.click(screen.getByRole("tab", { name: "Farm house" }));
      expect(screen.getByText("Type the farm's company name.")).toBeTruthy();
      await type("faz");
      expect(global.fetch).toHaveBeenCalledWith("/api/companies/search?q=faz&grouped=1");
      expect(searchPlacesTextAction).not.toHaveBeenCalled();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Fazenda Sol/ })); });
      await vi.waitFor(() => expect(setFarmNightAction).toHaveBeenCalledWith("K", "g1", "2026-12-14", "c1", expect.any(String)));
      expect(screen.queryByText("+ New company")).toBeNull();
    });
  });

  it("says to type at least 3 letters when there are no children", () => {
    renderPanel(add);
    expect(screen.getByText("Type at least 3 letters.")).toBeTruthy();
    expect(screen.getByRole("heading").textContent).toBe("Start here (pick up) · Mon 14 Dec, 05:00");
  });

  it("adds a pickup from a hotel result", async () => {
    const onDone = renderPanel(add);
    await type("tiv");
    expect(screen.getByRole("link", { name: "Hotels.com ↗" })).toBeTruthy();
    expect(screen.getByText("4.5 rating", { exact: false })).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Tivoli São Paulo/ })); });
    await vi.waitFor(() => expect(addBlockAction).toHaveBeenCalledWith("K", "start", { name: "Tivoli São Paulo", placeId: "p1", lat: -23.5, lng: -46.6, town: "São Paulo", types: null }, { day: "2026-12-14", startMin: 300 }, expect.any(String)));
    expect(refresh).toHaveBeenCalled();
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith({ id: "n1", title: "Pick up · Tivoli São Paulo", kind: "start" }));
  });

  it("next destination: a company becomes a visit at arrival", async () => {
    global.fetch = vi.fn(async () => ({ json: async () => (groupsOf([{ id: "c1", name: "Fazenda Ltda", fantasyName: "Fazenda Sol", city: "Franca", state: "SP", country: "Brazil", address: null }])) })) as unknown as typeof fetch;
    const onDone = renderPanel({ kind: "next", afterItemId: "p", afterTitle: "Pick up · Tivoli São Paulo", day: "2026-12-14" });
    expect(screen.getByRole("heading").textContent).toBe("Next destination after Pick up · Tivoli São Paulo");
    expect(screen.getByRole("tab", { name: "Company" }).getAttribute("aria-selected")).toBe("true");
    await type("faz");
    expect(global.fetch).toHaveBeenCalledWith("/api/companies/search?q=faz&grouped=1");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Fazenda Sol/ })); });
    await vi.waitFor(() => expect(addVisitAction).toHaveBeenCalledWith("K", "c1", { afterItemId: "p" }, expect.any(String)));
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith(null));
  });

  it("shows Google's failure as text", async () => {
    searchPlacesTextAction.mockResolvedValue({ ok: false, error: "Google search isn't answering. Try again in a minute." });
    renderPanel(add);
    await type("tiv");
    expect(screen.getByText("Google search isn't answering. Try again in a minute.")).toBeTruthy();
  });

  it("says when nothing is found", async () => {
    searchPlacesTextAction.mockResolvedValue({ ok: true, value: [] });
    renderPanel(add);
    await type("tiv");
    expect(screen.getByText("Nothing found. Try another name.")).toBeTruthy();
  });

  it("orders tabs and searches again when the tab changes", async () => {
    renderPanel(add);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Hotel", "Town or address"]);
    await type("tiv");
    fireEvent.click(screen.getByRole("tab", { name: "Town or address" }));
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(searchPlacesTextAction).toHaveBeenLastCalledWith("K", "tiv", { lodging: false, day: "2026-12-14", afterItemId: undefined });
  });

  it("changes a block's place", async () => {
    updateBlockAction.mockResolvedValue({ ok: true });
    const onDone = renderPanel({ kind: "edit-place", itemId: "i1", day: "2026-12-14" });
    expect(screen.getByRole("heading").textContent).toBe("Change place");
    await type("tiv");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Tivoli São Paulo/ })); });
    await vi.waitFor(() => expect(updateBlockAction).toHaveBeenCalledWith("i1", { place: { name: "Tivoli São Paulo", placeId: "p1", lat: -23.5, lng: -46.6, town: "São Paulo", types: null } }));
    await vi.waitFor(() => expect(onDone).toHaveBeenCalledWith(null));
  });

  it("Close has a touch tap target", () => {
    renderPanel(add);
    expect(screen.getByRole("button", { name: "Close" }).className).toContain("[@media(hover:none)]:min-h-11");
  });

  it("a double tap on a result adds one block", async () => {
    let resolve!: (v: unknown) => void;
    addBlockAction.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderPanel(add);
    await type("tiv");
    const row = screen.getByRole("button", { name: /Tivoli São Paulo/ });
    await act(async () => { fireEvent.click(row); fireEvent.click(row); });
    expect(addBlockAction).toHaveBeenCalledTimes(1);
    await act(async () => { resolve({ ok: true, value: { id: "n1", title: "t" } }); });
  });

  it("a double tap on a company adds one visit", async () => {
    let resolve!: (v: unknown) => void;
    addVisitAction.mockReturnValue(new Promise((r) => { resolve = r; }));
    global.fetch = vi.fn(async () => ({ json: async () => (groupsOf([{ id: "c1", name: "F", fantasyName: null, city: null, state: null, country: null, address: null }])) })) as unknown as typeof fetch;
    renderPanel({ kind: "add-visit", day: "2026-12-14", startMin: 540 });
    await type("faz");
    const row = screen.getByRole("button", { name: /F/ , hidden: false });
    await act(async () => { fireEvent.click(row); fireEvent.click(row); });
    expect(addVisitAction).toHaveBeenCalledTimes(1);
    await act(async () => { resolve({ ok: true }); });
  });

  it("shows a message when the place search throws", async () => {
    searchPlacesTextAction.mockRejectedValue(new Error("boom"));
    renderPanel(add);
    await type("tiv");
    expect(screen.getByText("Google search isn't answering. Try again in a minute.")).toBeTruthy();
    expect(screen.queryByText("Searching…")).toBeNull();
  });

  it("shows an error, not 'Nothing found', when the company fetch fails", async () => {
    global.fetch = vi.fn(async () => { throw new Error("offline"); }) as unknown as typeof fetch;
    renderPanel({ kind: "add-visit", day: "2026-12-14", startMin: 540 });
    await type("faz");
    expect(screen.getByText("Company search isn't answering. Try again in a minute.")).toBeTruthy();
    expect(screen.queryByText("Nothing found. Try another name.")).toBeNull();
    expect(screen.queryByText("Searching…")).toBeNull();
  });

  it("picking an office of a multi-office company adds that office as the visit", async () => {
    const offices = [
      { id: "o1", name: "Cooxupé", fantasyName: null, city: "Guaxupé", state: "MG", country: "Brazil", address: "Av. Um, 1" },
      { id: "o2", name: "Cooxupé", fantasyName: null, city: "Santos", state: "SP", country: "Brazil", address: "Rua Brasil, 100" },
    ];
    global.fetch = vi.fn(async () => ({ json: async () => ({ companies: offices, groups: [{ key: "cooxupe", label: "Cooxupé", offices }] }) })) as unknown as typeof fetch;
    renderPanel({ kind: "add-visit", day: "2026-12-14", startMin: 540 });
    await type("coo");
    expect(global.fetch).toHaveBeenCalledWith("/api/companies/search?q=coo&grouped=1");
    fireEvent.click(screen.getByRole("button", { name: /Cooxupé/ }));
    await act(async () => { fireEvent.click(screen.getByText("Rua Brasil, 100")); });
    await vi.waitFor(() => expect(addVisitAction).toHaveBeenCalledWith("K", "o2", { day: "2026-12-14", startMin: 540 }, expect.any(String)));
  });
});
