import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { johJohTrip } from "@/test/trip-fixture";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/trips/[key]/actions", () => ({
  addVisitAction: vi.fn(),
  moveItemAction: vi.fn(),
  setOvernightAction: vi.fn(),
  planTripAction: vi.fn(),
  renameTripKeyAction: vi.fn(),
  setStageAction: vi.fn(),
  setVisitStatusAction: vi.fn(),
  setVisitLocationAction: vi.fn(),
  setMealPlaceAction: vi.fn(),
  suggestPlacesAction: vi.fn().mockResolvedValue({ ok: true, value: [] }),
}));
vi.mock("@/app/trips/[key]/block-actions", () => ({
  addBlockAction: vi.fn(),
  updateBlockAction: vi.fn(),
  searchPlacesTextAction: vi.fn(),
}));

import CalendarPage from "./CalendarPage";

const bar = <nav aria-label="Main">The bar</nav>;
const headerLine = () => screen.getByRole("heading", { level: 1, name: "Joh Joh origin trip" }).parentElement!;

describe("CalendarPage", () => {
  it("links back to the trips list", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff={false} bar={bar} />);
    expect(screen.getByRole("link", { name: "← Trips" })).toHaveAttribute("href", "/");
  });

  it("puts Stage and Rename key in the header line for staff, with no stage row of its own", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
    const line = headerLine();
    expect(within(line).getByRole("link", { name: "← Trips" })).toBeInTheDocument();
    expect(within(line).getByRole("combobox", { name: /^Stage/ })).toHaveValue("draft");
    expect(within(line).getByRole("button", { name: "Rename key" })).toBeInTheDocument();
    expect(within(line).getByRole("button", { name: "Email overview" })).toBeInTheDocument();
    expect(screen.getAllByRole("combobox", { name: /^Stage/ })).toHaveLength(1);
    expect(screen.queryByText("Rename trip key")).toBeNull();
  });

  it("shows others the stage as a label, without staff controls", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff={false} bar={bar} />);
    const line = headerLine();
    expect(within(line).getByText("Draft")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /^Stage/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Rename key" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Email overview" })).toBeNull();
    expect(within(line).getByRole("link", { name: "Itinerary view" })).toHaveAttribute("href", "/trips/JOH-JUL27");
  });

  it("shows the legend with the four kinds", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff={false} bar={bar} />);
    const legend = screen.getByRole("list", { name: "Legend" });
    for (const label of ["Visit, confirmed", "Visit, awaiting supplier", "Drive", "Meal"]) {
      expect(within(legend).getByText(label)).toBeInTheDocument();
    }
  });

  it("lets the legend wrap on narrow screens and keeps it one 24px line from 1024px", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff={false} bar={bar} />);
    expect(screen.getByRole("list", { name: "Legend" })).toHaveClass("flex-wrap", "min-h-6", "lg:h-6", "lg:flex-nowrap", "lg:py-0");
  });

  it("gives the staff calendar's drag instructions a stable id, the same on server and browser", () => {
    const { container } = render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
    const blocks = container.querySelectorAll('[aria-roledescription="draggable"]');
    expect(blocks.length).toBeGreaterThan(0);
    blocks.forEach((b) => expect(b).toHaveAttribute("aria-describedby", "trip-calendar"));
    expect(document.getElementById("trip-calendar")).not.toBeNull();
  });

  it("renders the bar it's given", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
    expect(screen.getByRole("navigation", { name: "Main" })).toHaveTextContent("The bar");
  });

  it("warns staff of a short drive and never shows it to others", () => {
    const tight = () => {
      const t = johJohTrip();
      t.items = t.items.map((i) => (i.title === "Exporter" ? { ...i, startMin: 765, endMin: 945 } : i));
      return t;
    };
    const staff = render(<CalendarPage trip={tight()} isStaff bar={bar} />);
    expect(screen.getByText("30 min short")).toBeInTheDocument();
    staff.unmount();
    render(<CalendarPage trip={tight()} isStaff={false} bar={bar} />);
    expect(screen.queryByText(/min short/)).toBeNull();
  });

  it("Choose hotel opens the hotel view in the drawer and ← Suppliers returns", () => {
    render(<CalendarPage trip={johJohTrip()} isStaff bar={bar} />);
    expect(screen.queryByRole("button", { name: "← Suppliers" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Overnight: Hotel Guaxupé" }));
    expect(screen.getByRole("heading", { name: "Hotel for this night · Tue 6 Jul" })).toBeInTheDocument();
    const list = screen.getByText("Suggested suppliers");
    expect(list).toBeInTheDocument();
    expect(list.closest("[hidden]")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "← Suppliers" }));
    expect(screen.queryByRole("heading", { name: /Hotel for this night/ })).toBeNull();
    expect(screen.getByText("Suggested suppliers").closest("[hidden]")).toBeNull();
  });
});
