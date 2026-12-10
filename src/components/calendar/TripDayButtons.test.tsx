import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PlanItem } from "@/lib/trips/types";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/app/trips/[key]/day-actions", () => ({ changeTripDaysAction: vi.fn() }));

import { changeTripDaysAction } from "@/app/trips/[key]/day-actions";
import TripDayButtons from "./TripDayButtons";

const plan = (id: string, kind: string, title: string, day = "2026-12-13") => ({ id, kind, title, day, endDay: null }) as unknown as PlanItem;

describe("TripDayButtons", () => {
  beforeEach(() => {
    vi.mocked(changeTripDaysAction).mockReset().mockResolvedValue({ ok: true });
    refresh.mockReset();
  });

  it("puts + on the outside: before − at the start, after it at the end", () => {
    const { container, rerender } = render(<TripDayButtons tripKey="K" edge="start" day="2026-12-13" items={[]} canRemove onError={() => {}} />);
    expect([...container.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["+", "−"]);
    rerender(<TripDayButtons tripKey="K" edge="end" day="2026-12-18" items={[]} canRemove onError={() => {}} />);
    expect([...container.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["−", "+"]);
  });

  it("adds a day before the first straight away", async () => {
    render(<TripDayButtons tripKey="K" edge="start" day="2026-12-13" items={[]} canRemove onError={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /^Add a day before/ }));
    await waitFor(() => expect(changeTripDaysAction).toHaveBeenCalledWith("K", "start", 1));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("takes an empty day off without asking", async () => {
    render(<TripDayButtons tripKey="K" edge="end" day="2026-12-18" items={[plan("a", "visit", "Cooxupé", "2026-12-17")]} canRemove onError={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /off the trip$/ }));
    await waitFor(() => expect(changeTripDaysAction).toHaveBeenCalledWith("K", "end", -1));
  });

  it("asks first when something is planned on the day, naming it but not the drives", async () => {
    const items = [plan("a", "start", "Pick up · GRU"), plan("b", "drive", "Drive"), plan("c", "meal", "Dinner · Bar")];
    render(<TripDayButtons tripKey="K" edge="start" day="2026-12-13" items={items} canRemove onError={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /off the trip$/ }));
    expect(changeTripDaysAction).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Its 2 plans go too: Pick up · GRU, Dinner · Bar.");
    fireEvent.click(screen.getByRole("button", { name: "Take day off" }));
    await waitFor(() => expect(changeTripDaysAction).toHaveBeenCalledWith("K", "start", -1));
  });

  it("can't take off a one-day trip's day, and passes errors up", async () => {
    const onError = vi.fn();
    vi.mocked(changeTripDaysAction).mockResolvedValue({ ok: false, error: "Nope." });
    render(<TripDayButtons tripKey="K" edge="end" day="2026-12-13" items={[]} canRemove={false} onError={onError} />);
    expect(screen.getByRole("button", { name: /off the trip$/ })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /^Add a day after/ }));
    await waitFor(() => expect(onError).toHaveBeenCalledWith("Nope."));
  });
});
