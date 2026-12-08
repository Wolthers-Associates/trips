import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { item, johJohTrip } from "@/test/trip-fixture";
import PlanBlock, { blockClass } from "./PlanBlock";

const trip = johJohTrip();

describe("PlanBlock", () => {
  it("shows a visit's programme at its times, with who and the end of each part implied", () => {
    const visit = item({ kind: "visit", title: "COOXUPE", status: "confirmed", startMin: 540, endMin: 1080,
      programme: [{ at: 0, label: "Quality department", person: "Paulo Souza" }, { at: 180, label: "Lunch", person: null }, { at: 270, label: "Presentations", person: null }] });
    render(<PlanBlock item={visit} pxPerHour={48} />);
    expect(screen.getByText("Quality department")).toBeInTheDocument();
    expect(screen.getByText("with Paulo Souza")).toBeInTheDocument();
    // Each part is as tall as its time: the first gives the heading its room, Lunch is 1h 30 at 48 px an hour.
    expect(screen.getByText("Quality department").closest("p")).toHaveStyle({ minHeight: "88px" });
    expect(screen.getByText("Lunch").closest("p")).toHaveStyle({ minHeight: "72px" });
    expect(screen.getByText("Presentations").closest("p")!.className).toContain("border-dashed");
  });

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

  const flight = item({ kind: "flight", title: "Flight GRU → ZRH", day: "2027-07-06", endDay: "2027-07-07", startMin: 1300, endMin: 425 });
  const ev = item({ kind: "event", title: "SCTA dinner", subtitle: "Swiss Coffee Trade Association", startMin: 1140, endMin: 1320 });

  it("draws a flight's landing piece as 'lands 07:05'", () => {
    render(<PlanBlock item={{ ...flight, day: "2027-07-07", piece: "last", startMin: 0, endMin: 425 }} />);
    expect(screen.getByText("lands 07:05")).toBeInTheDocument();
    expect(screen.getByText("Flight GRU → ZRH")).toBeInTheDocument();
  });

  it("draws the first piece of an overnight flight as its departure", () => {
    render(<PlanBlock item={{ ...flight, piece: "first", endMin: 1440 }} />);
    expect(screen.getByText("leaves 21:40")).toBeInTheDocument();
  });

  it("draws a same-day flight and a train with their range", () => {
    const { container } = render(<PlanBlock item={item({ kind: "train", title: "Train ZRH → BRN", startMin: 550, endMin: 665 })} />);
    expect(screen.getByText("09:10 – 11:05")).toBeInTheDocument();
    expect(container.querySelector("svg[aria-hidden]")).not.toBeNull();
  });

  it("labels an event", () => {
    render(<PlanBlock item={ev} />);
    expect(screen.getByText("Event")).toBeInTheDocument();
    expect(screen.getByText("SCTA dinner")).toBeInTheDocument();
    expect(screen.getByText("19:00 – 22:00")).toBeInTheDocument();
    expect(screen.getByText("Swiss Coffee Trade Association")).toBeInTheDocument();
  });

  it("gives a walk the walk icon and the drive fill", () => {
    const walk = item({ kind: "drive", title: "Walk to Hotel", startMin: 600, endMin: 608, durationS: 480, distanceM: 600 });
    const { container } = render(<PlanBlock item={walk} />);
    expect(container.querySelector("svg[aria-hidden]")).not.toBeNull();
    expect(container.firstElementChild!.className).toContain("bg-cal-drive");
    expect(screen.getByText(/Walk 8 min/)).toBeInTheDocument();
  });

  it("gives flights, trains and events their own fills", () => {
    expect(blockClass(flight)).toContain("bg-cal-flight");
    expect(blockClass(item({ kind: "train" }))).toContain("bg-cal-train");
    expect(blockClass(ev)).toContain("bg-cal-event");
  });
});
