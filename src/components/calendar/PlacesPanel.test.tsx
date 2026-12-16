import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { DndContext } from "@dnd-kit/core";

const setOvernightAction = vi.fn();
const setMealPlaceAction = vi.fn();
const place = { placeId: "p1", name: "Hotel Dona Beja", address: "x", lat: 0, lng: 0, rating: 4.5, ratingCount: 10, usedCount: 0, distanceKm: 3 };
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const suggestPlacesAction = vi.fn(async (..._a: unknown[]) => ({ ok: true, value: [place] }));
vi.mock("@/app/trips/[key]/actions", () => ({
  suggestPlacesAction: (...a: unknown[]) => suggestPlacesAction(...a),
  setOvernightAction: (...a: unknown[]) => setOvernightAction(...a),
  setMealPlaceAction: (...a: unknown[]) => setMealPlaceAction(...a),
}));

import PlacesPanel from "./PlacesPanel";

const hotel = { kind: "hotel", day: "2026-12-13", groupId: "g1" } as const;

function renderPanel(target: Parameters<typeof PlacesPanel>[0]["target"]) {
  return render(
    <DndContext>
      <PlacesPanel tripKey="K" target={target} town="Patrocínio" adults={4} onClose={() => {}} />
    </DndContext>,
  );
}

describe("PlacesPanel", () => {
  beforeEach(() => {
    setOvernightAction.mockResolvedValue({ ok: true });
    setMealPlaceAction.mockResolvedValue({ ok: true });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows a Hotels.com link on a hotel row", async () => {
    renderPanel(hotel);
    const link = await screen.findByRole("link", { name: "Hotels.com ↗" });
    expect(link.getAttribute("href")).toMatch(/^https:\/\/www\.hotels\.com\/Hotel-Search\?/);
    expect(link.getAttribute("href")).toContain("startDate=2026-12-13");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer");
  });

  it("keeps the link out of the pick button, and clicking it does not choose the hotel", async () => {
    renderPanel(hotel);
    const link = await screen.findByRole("link", { name: "Hotels.com ↗" });
    expect(link.closest("button")).toBeNull();
    fireEvent.click(link);
    expect(setOvernightAction).not.toHaveBeenCalled();
  });

  it("still chooses the hotel when the pick button is clicked", async () => {
    renderPanel(hotel);
    fireEvent.click(await screen.findByRole("button", { name: /Hotel Dona Beja/ }));
    await vi.waitFor(() => expect(setOvernightAction).toHaveBeenCalledWith("K", "g1", "2026-12-13", place, expect.any(String)));
  });

  it("marks a restaurant usually shut at the meal's time", async () => {
    suggestPlacesAction.mockResolvedValueOnce({ ok: true, value: [{ ...place, name: "Cantina", closed: "Closed Mondays" } as typeof place] });
    renderPanel({ kind: "meal", day: "2026-12-14", itemId: "m", startMin: 1110 });
    expect(await screen.findByText("Closed Mondays")).toHaveClass("text-cal-error-ink");
  });

  it("shows no Hotels.com link for lunch", async () => {
    renderPanel({ kind: "meal", day: "2026-12-13", itemId: "i1", startMin: 19 * 60 });
    expect(screen.getByRole("heading").textContent).toBe("Dinner · Sun 13 Dec");
    await screen.findByText("Hotel Dona Beja");
    expect(screen.queryByRole("link", { name: /Hotels\.com/ })).toBeNull();
  });

  it("searches a meal's restaurant by name, and picks it as the meal's place", async () => {
    const meal = { kind: "meal", day: "2026-12-15", itemId: "m1", startMin: 1155 } as const;
    const cantina = { ...place, placeId: "r9", name: "Cantina da Nona", address: "Rua A, Guaxupé", usedCount: 0, distanceKm: 1.4 };
    renderPanel(meal);
    await screen.findByText("Hotel Dona Beja");
    expect(suggestPlacesAction).toHaveBeenLastCalledWith("K", meal, undefined);
    suggestPlacesAction.mockResolvedValueOnce({ ok: true, value: [cantina] });
    fireEvent.change(screen.getByLabelText("Restaurant name"), { target: { value: "cantina" } });
    fireEvent.click(await screen.findByText("Cantina da Nona"));
    expect(suggestPlacesAction).toHaveBeenLastCalledWith("K", meal, "cantina");
    expect(screen.getByText("4.5 rating · 1 km · Rua A, Guaxupé")).toBeInTheDocument();
    await vi.waitFor(() => expect(setMealPlaceAction).toHaveBeenCalledWith("m1", cantina));
  });

  it("has no name search for hotels here: the hotel search has its own", async () => {
    renderPanel(hotel);
    await screen.findByText("Hotel Dona Beja");
    expect(screen.queryByLabelText("Restaurant name")).toBeNull();
  });
});
