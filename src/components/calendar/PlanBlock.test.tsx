import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { johJohTrip } from "@/test/trip-fixture";
import PlanBlock from "./PlanBlock";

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
});
