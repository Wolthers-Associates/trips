import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { splitCards } from "@/lib/trips/dashboard-model";
import { sampleCards } from "@/test/dashboard-fixture";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

import Dashboard from "./Dashboard";

const { current, past } = splitCards(sampleCards(new Date("2026-12-03T12:00:00Z")));

const cardOf = (key: string) => screen.getByRole("button", { name: `Copy ${key}` }).closest("article") as HTMLElement;

beforeEach(() => {
  push.mockReset();
  document.cookie = "trips_view=; Path=/; Max-Age=0";
});

describe("Dashboard (cards)", () => {
  it("shows current and past trips under their headings", () => {
    render(<Dashboard current={current} past={past} initialView="cards" />);
    expect(screen.getByRole("heading", { name: "Current & upcoming" })).toBeInTheDocument();
    expect(screen.getByText("4 trips")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Past" })).toBeInTheDocument();
    expect(screen.getByText("2 trips")).toBeInTheDocument();
    expect(screen.getAllByRole("article")[0]).toHaveTextContent("Swiss buyers · Mogiana");
  });

  it("filters as you type", () => {
    render(<Dashboard current={current} past={past} initialView="cards" />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search trips" }), { target: { value: "varginha" } });
    expect(screen.getAllByRole("article")).toHaveLength(1);
    expect(screen.getByText("Joh Joh origin trip")).toBeInTheDocument();
    expect(screen.getByText("1 trip")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Past" })).toBeNull();
  });

  it("copies the key without opening the trip", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<Dashboard current={current} past={past} initialView="cards" />);
    fireEvent.click(screen.getByRole("button", { name: "Copy JOH-DEC26" }));
    expect(writeText).toHaveBeenCalledWith("JOH-DEC26");
    expect(await within(cardOf("JOH-DEC26")).findByText("Copied")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("links each card to its calendar", () => {
    render(<Dashboard current={current} past={past} initialView="cards" />);
    expect(screen.getByRole("link", { name: "Joh Joh origin trip" })).toHaveAttribute("href", "/trips/JOH-DEC26/calendar");
  });

  it("offers to plan an unplanned trip", () => {
    render(<Dashboard current={current} past={past} initialView="cards" />);
    const card = cardOf("NRD-JAN27");
    expect(card).toHaveTextContent("Route not planned yet");
    expect(within(card).getByRole("link", { name: "Plan route →" })).toHaveAttribute("href", "/trips/NRD-JAN27/calendar");
  });

  it("keeps the + bar when nothing is upcoming", () => {
    render(<Dashboard current={[]} past={past} initialView="cards" />);
    expect(screen.getByText("No upcoming trips")).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: "New trip" }).map((l) => l.getAttribute("href"));
    expect(links).toContain("/trips/new");
  });

  it("shows the strip wording", () => {
    render(<Dashboard current={current} past={past} initialView="cards" />);
    expect(cardOf("SWC-DEC26")).toHaveTextContent("Day 3 of 5 · on the road");
    expect(cardOf("BHC-FEB27")).toHaveTextContent("In 2 months");
    expect(cardOf("JOH-SEP26")).toHaveTextContent("Completed");
    expect(cardOf("FWS-AUG26")).toHaveTextContent("Completed");
  });

  it("gives the trip's dates their weekdays", () => {
    render(<Dashboard current={current} past={past} initialView="cards" />);
    expect(cardOf("JOH-DEC26")).toHaveTextContent("Sun 13 – Fri 18 Dec 2026");
  });

  it("gives each stop on the route its weekday and day", () => {
    render(<Dashboard current={current} past={past} initialView="cards" />);
    const card = cardOf("JOH-DEC26");
    expect(within(card).getByText("Guaxupé").nextSibling).toHaveTextContent("Sun 13");
    expect(within(card).getByText("Varginha").nextSibling).toHaveTextContent("Tue 15");
    expect(within(card).getByText("Carmo de Minas").nextSibling).toHaveTextContent("Wed 16");
  });

  it("keeps the strip wording readable where the fill ends", () => {
    render(<Dashboard current={current} past={past} initialView="cards" />);
    // Dark text on the bare strip, and a white copy clipped to the fill, which screen readers skip.
    const copies = within(cardOf("SWC-DEC26")).getAllByText("Day 3 of 5 · on the road");
    expect(copies).toHaveLength(2);
    expect(copies.filter((c) => c.closest("[aria-hidden='true']"))).toHaveLength(1);
  });

  it("lets a click on the time strip open the trip", () => {
    render(<Dashboard current={current} past={past} initialView="cards" />);
    const strip = within(cardOf("JOH-DEC26")).getByText("In 10 days").parentElement as HTMLElement;
    expect(strip).toHaveClass("pointer-events-none");
  });

  it("draws visit squares only while they fit on the card", () => {
    const many = { ...current[1], key: "MANY-DEC26", visits: { total: 15, confirmed: 3, declined: 0, label: "3/15 confirmed" } };
    render(<Dashboard current={[current[0], many]} past={[]} initialView="cards" />);
    expect(within(cardOf("SWC-DEC26")).getByTestId("visit-pips")).toBeInTheDocument();
    expect(within(cardOf("MANY-DEC26")).queryByTestId("visit-pips")).toBeNull();
    expect(cardOf("MANY-DEC26")).toHaveTextContent("3/15 confirmed");
  });

  it("switches to the table and remembers it", () => {
    render(<Dashboard current={current} past={past} initialView="cards" />);
    fireEvent.click(screen.getByRole("button", { name: "Table" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(document.cookie).toContain("trips_view=table");
    expect(screen.getByRole("button", { name: "Table" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("New trip").closest("a")).toHaveAttribute("href", "/trips/new");

    fireEvent.click(screen.getByRole("button", { name: "Cards" }));
    expect(screen.queryByRole("table")).toBeNull();
    expect(document.cookie).toContain("trips_view=cards");
  });

  it("starts in the saved view", () => {
    render(<Dashboard current={current} past={past} initialView="table" />);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("a client gets no + bar, no + New trip and no Plan route", () => {
    const { unmount } = render(<Dashboard current={current} past={past} initialView="cards" audience="client" />);
    expect(screen.queryByRole("link", { name: "New trip" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Plan route →" })).toBeNull();
    expect(cardOf("NRD-JAN27")).toHaveTextContent("Route not planned yet");
    unmount();
    render(<Dashboard current={current} past={past} initialView="table" audience="client" />);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.queryByText("New trip")).toBeNull();
    expect(screen.queryByRole("link", { name: /New trip/ })).toBeNull();
  });

  it("a client's card opens the trip page, staff's opens the calendar", () => {
    const { unmount } = render(<Dashboard current={current} past={past} initialView="cards" audience="client" />);
    expect(screen.getByRole("link", { name: "Joh Joh origin trip" })).toHaveAttribute("href", "/trips/JOH-DEC26");
    unmount();
    render(<Dashboard current={current} past={past} initialView="cards" />);
    expect(screen.getByRole("link", { name: "Joh Joh origin trip" })).toHaveAttribute("href", "/trips/JOH-DEC26/calendar");
  });
});
