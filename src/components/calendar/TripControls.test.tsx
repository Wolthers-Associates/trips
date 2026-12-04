import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, replace: vi.fn() }) }));
vi.mock("@/app/trips/[key]/actions", () => ({ renameTripAction: vi.fn() }));

import { renameTripAction } from "@/app/trips/[key]/actions";
import { RenameTrip } from "./TripControls";

describe("RenameTrip", () => {
  beforeEach(() => {
    vi.mocked(renameTripAction).mockReset();
    refresh.mockReset();
  });

  it("saves the new name", async () => {
    vi.mocked(renameTripAction).mockResolvedValue({ ok: true });
    render(<RenameTrip tripKey="RIC-DEC26" title="Old" />);
    fireEvent.click(screen.getByRole("button", { name: "Rename trip" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Trip name" }), { target: { value: "Brazil Dec 2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    await waitFor(() => expect(renameTripAction).toHaveBeenCalledWith("RIC-DEC26", "Brazil Dec 2026"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("shows the error", async () => {
    vi.mocked(renameTripAction).mockResolvedValue({ ok: false, error: "Give the trip a name." });
    render(<RenameTrip tripKey="RIC-DEC26" title="Old" />);
    fireEvent.click(screen.getByRole("button", { name: "Rename trip" }));
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    expect(await screen.findByText("Give the trip a name.")).toBeInTheDocument();
  });

  it("Escape cancels", () => {
    render(<RenameTrip tripKey="RIC-DEC26" title="Old" />);
    fireEvent.click(screen.getByRole("button", { name: "Rename trip" }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Trip name" }), { key: "Escape" });
    expect(screen.getByRole("button", { name: "Rename trip" })).toBeInTheDocument();
    expect(renameTripAction).not.toHaveBeenCalled();
  });
});
