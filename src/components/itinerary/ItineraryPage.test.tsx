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

  it("keeps its current look whatever the theme until it is converted", () => {
    const { container } = render(<ItineraryPage trip={johJohTrip()} isStaff={false} />);
    expect(container.firstElementChild).toHaveAttribute("data-pinned");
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

  it("marks today by the clock where the trip is", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-27T01:30:00Z")); // 22:30 on the 26th in Brazil, 02:30 on the 27th in Amsterdam
    try {
      const day = item({ day: "2026-10-27", kind: "visit", title: "Host Visit", startMin: 600, endMin: 720 });
      const at = (startPlace: { label: string; lat: number; lng: number }) =>
        johJohTrip({ startDate: "2026-10-27", endDate: "2026-10-27", startPlace, items: [day] });

      const { unmount } = render(<ItineraryPage trip={at({ label: "Amsterdam", lat: 52.37, lng: 4.9 })} isStaff={false} />);
      expect(screen.getByText("Day 1").closest(".bg-amber-600")).not.toBeNull();
      unmount();

      render(<ItineraryPage trip={at({ label: "Santos", lat: -23.96, lng: -46.33 })} isStaff={false} />);
      expect(screen.getByText("Day 1").closest(".bg-amber-600")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("numbers days by their place in the trip, like the email", () => {
    const trip = johJohTrip();
    trip.items = trip.items.filter((i) => i.day !== "2027-07-06").concat(item({ day: "2027-07-08", kind: "visit", title: "Late visit", startMin: 600, endMin: 720 }));
    render(<ItineraryPage trip={trip} isStaff={false} />);
    expect(screen.getByText("Day 2")).toBeInTheDocument();
    expect(screen.getByText("Day 3")).toBeInTheDocument();
    expect(screen.queryByText("Day 1")).toBeNull();
  });
});
