import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { item, johJohTrip } from "@/test/trip-fixture";
import PlanBlock, { blockClass } from "./PlanBlock";

const trip = johJohTrip();

describe("PlanBlock", () => {
  it("outlines proposed visits with a dashed border", () => {
    const { container } = render(<PlanBlock item={trip.items[4]} />);
    expect(container.firstElementChild!.className).toContain("border-dashed");
    expect(screen.getByText("Awaiting supplier")).toBeInTheDocument();
  });

  it("never uses a left accent bar", () => {
    const { container } = render(
      <div>
        {trip.items.filter((i) => i.kind !== "overnight").map((i) => (
          <PlanBlock key={i.id} item={i} />
        ))}
      </div>,
    );
    container.querySelectorAll("*").forEach((el) => expect(el.className).not.toMatch(/border-l-/));
  });

  it("shows drive time, distance and road names in brackets", () => {
    render(<PlanBlock item={trip.items[0]} />);
    expect(screen.getByText("Drive 5h 30 · 440 km")).toBeInTheDocument();
    expect(screen.getByText("(Imigrantes, Bandeirantes, Anhanguera)")).toBeInTheDocument();
  });

  it("gives pickup, stop and drop-off the same plain card, and a pickup its town", () => {
    for (const kind of ["start", "stop", "finish"] as const) {
      expect(blockClass(item({ kind }))).toBe("bg-cal-card border border-cal-swatch-line text-cal-ink");
    }
    render(<PlanBlock item={item({ kind: "start", title: "Pick up · Tivoli", place: { label: "Tivoli", lat: 0, lng: 0, town: "São Paulo" } })} />);
    expect(screen.getByText("São Paulo")).toBeInTheDocument();
  });

  it("shows a warning on a drive in the error colour", () => {
    const drive = trip.items.find((i) => i.kind === "drive")!;
    const { container } = render(<PlanBlock item={drive} warning="125 min short" />);
    expect(screen.getByText("125 min short")).toBeInTheDocument();
    expect(container.firstElementChild!.className).toContain("bg-cal-error");
  });
});
