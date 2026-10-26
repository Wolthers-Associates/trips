import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { item, johJohTrip } from "@/test/trip-fixture";

vi.mock("./RouteMap", () => ({ default: () => <div data-testid="route-map" /> }));

import ItineraryPage from "./ItineraryPage";

describe("ItineraryPage", () => {
  it("shows drives with road names, drive detail, overnights and the closing line", () => {
    render(<ItineraryPage trip={johJohTrip()} isStaff={false} />);
    expect(screen.getByText("Depart Santos (Imigrantes, Bandeirantes, Anhanguera)")).toBeInTheDocument();
    expect(screen.getByText("Drive 5h 30 · 440 km")).toBeInTheDocument();
    expect(screen.getByText("Overnight · Hotel Guaxupé")).toBeInTheDocument();
    expect(screen.getByText("End of Coffee Trip")).toBeInTheDocument();
    expect(screen.getByText("JOH-JUL27")).toBeInTheDocument();
    expect(screen.getByTestId("route-map")).toBeInTheDocument();
    expect(screen.getAllByText("Pending").length).toBeGreaterThan(0);
  });

  it("shows notes to staff only", () => {
    const withNote = johJohTrip();
    withNote.items[2].notes = "call João";
    render(<ItineraryPage trip={withNote} isStaff={true} />);
    expect(screen.getByText("call João")).toBeInTheDocument();
  });

  it("renders an old trip without coordinates, hiding the map", () => {
    const old = johJohTrip({
      items: [item({ kind: "other", startMin: 1080, title: "Daniel's Flight to Frankfurt", status: "confirmed", day: "2025-09-30" })],
      startPlace: null,
    });
    render(<ItineraryPage trip={old} isStaff={false} />);
    expect(screen.getByText("Daniel's Flight to Frankfurt")).toBeInTheDocument();
    expect(screen.queryByTestId("route-map")).toBeNull();
    expect(screen.queryByText(/note/i)).toBeNull();
  });
});
