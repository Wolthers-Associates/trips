import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { splitCards } from "@/lib/trips/dashboard-model";
import { sampleCards } from "@/test/dashboard-fixture";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }));

import TripTable from "./TripTable";

const { current, past } = splitCards(sampleCards(new Date("2026-12-03T12:00:00Z")));

const rowOf = (key: string) => screen.getByText(key).closest("tr") as HTMLElement;
const firstDataRow = () => screen.getAllByRole("row")[1];

beforeEach(() => push.mockReset());

describe("TripTable", () => {
  it("groups past trips under a Past row", () => {
    render(<TripTable current={current} past={past} />);
    expect(screen.getByText("Past · 2")).toBeInTheDocument();
    expect(screen.queryByText(/Current & upcoming/)).toBeNull();
  });

  it("sorts by dates by default", () => {
    render(<TripTable current={current} past={past} />);
    expect(screen.getByRole("columnheader", { name: /Dates/ })).toHaveAttribute("aria-sort", "ascending");
    expect(firstDataRow()).toHaveTextContent("SWC-DEC26");
  });

  it("sorts by a column when its header is clicked, within each group", () => {
    render(<TripTable current={current} past={past} />);
    fireEvent.click(screen.getByRole("button", { name: "Stage" }));
    expect(firstDataRow()).toHaveTextContent("Draft");
    expect(screen.getByRole("columnheader", { name: /Stage/ })).toHaveAttribute("aria-sort", "ascending");
    fireEvent.click(screen.getByRole("button", { name: "Stage" }));
    expect(firstDataRow()).toHaveTextContent("Confirmed");
    expect(screen.getByRole("columnheader", { name: /Stage/ })).toHaveAttribute("aria-sort", "descending");
    const rows = screen.getAllByRole("row").map((r) => r.textContent ?? "");
    expect(rows.findIndex((t) => t.startsWith("Past · 2"))).toBe(5);
  });

  it("opens a trip when its row is clicked", () => {
    render(<TripTable current={current} past={past} />);
    fireEvent.click(rowOf("JOH-DEC26"));
    expect(push).toHaveBeenCalledWith("/trips/JOH-DEC26/calendar");
    expect(screen.getByRole("link", { name: "Joh Joh origin trip" })).toHaveAttribute("href", "/trips/JOH-DEC26/calendar");
  });

  it("shows unplanned trips plainly", () => {
    render(<TripTable current={current} past={past} />);
    expect(rowOf("NRD-JAN27")).toHaveTextContent("Route not planned yet");
    expect(rowOf("NRD-JAN27")).not.toHaveTextContent("No visits yet");
  });

  it("a client's row opens the trip page", () => {
    render(<TripTable current={current} past={past} audience="client" />);
    fireEvent.click(rowOf("JOH-DEC26"));
    expect(push).toHaveBeenCalledWith("/trips/JOH-DEC26");
    expect(screen.getByRole("link", { name: "Joh Joh origin trip" })).toHaveAttribute("href", "/trips/JOH-DEC26");
  });
});
