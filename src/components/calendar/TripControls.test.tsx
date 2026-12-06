import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const refresh = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, replace }) }));
vi.mock("@/app/trips/[key]/actions", () => ({ renameTripAction: vi.fn(), deleteTripAction: vi.fn(), renameTripKeyAction: vi.fn(), setStageAction: vi.fn() }));

import { deleteTripAction, renameTripAction } from "@/app/trips/[key]/actions";
import { DeleteTrip, RenameTrip, TripMenuActions } from "./TripControls";

describe("RenameTrip", () => {
  beforeEach(() => {
    vi.mocked(renameTripAction).mockReset();
    refresh.mockReset();
  });

  it("saves the new name", async () => {
    vi.mocked(renameTripAction).mockResolvedValue({ ok: true });
    render(<RenameTrip tripKey="RIC-DEC26" title="Old" />);
    fireEvent.click(screen.getByRole("button", { name: /^Rename trip/ }));
    fireEvent.change(screen.getByRole("textbox", { name: "Trip name" }), { target: { value: "Brazil Dec 2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    await waitFor(() => expect(renameTripAction).toHaveBeenCalledWith("RIC-DEC26", "Brazil Dec 2026"));
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("shows the error", async () => {
    vi.mocked(renameTripAction).mockResolvedValue({ ok: false, error: "Give the trip a name." });
    render(<RenameTrip tripKey="RIC-DEC26" title="Old" />);
    fireEvent.click(screen.getByRole("button", { name: /^Rename trip/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    expect(await screen.findByText("Give the trip a name.")).toBeInTheDocument();
  });

  it("Escape cancels", () => {
    render(<RenameTrip tripKey="RIC-DEC26" title="Old" />);
    fireEvent.click(screen.getByRole("button", { name: /^Rename trip/ }));
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Trip name" }), { key: "Escape" });
    expect(screen.getByRole("button", { name: /^Rename trip/ })).toBeInTheDocument();
    expect(renameTripAction).not.toHaveBeenCalled();
  });
});

describe("DeleteTrip", () => {
  const TEXT = "Delete Goodme Brazil (RIC-DEC26)? This removes its plan, people and comments for good.";
  beforeEach(() => {
    vi.mocked(deleteTripAction).mockReset();
    replace.mockReset();
  });
  const open = () => {
    render(<DeleteTrip tripKey="RIC-DEC26" title="Goodme Brazil" />);
    fireEvent.click(screen.getByRole("button", { name: "Delete trip" }));
  };

  it("Delete stays off until the key is typed", () => {
    open();
    expect(screen.getByText(TEXT)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Type RIC-DEC26 to confirm" }), { target: { value: "ric-dec26 " } });
    expect(screen.getByRole("button", { name: "Delete" })).toBeEnabled();
  });

  it("deletes once and goes to the dashboard", async () => {
    let resolve!: (v: { ok: true }) => void;
    vi.mocked(deleteTripAction).mockReturnValue(new Promise((r) => (resolve = r)));
    open();
    fireEvent.change(screen.getByRole("textbox", { name: "Type RIC-DEC26 to confirm" }), { target: { value: "ric-dec26 " } });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleteTripAction).toHaveBeenCalledTimes(1);
    expect(deleteTripAction).toHaveBeenCalledWith("RIC-DEC26", "ric-dec26 ");
    resolve({ ok: true });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
  });

  it("shows the server's refusal", async () => {
    vi.mocked(deleteTripAction).mockResolvedValue({ ok: false, error: "This trip has expenses or driver costs recorded. Remove them before deleting the trip." });
    open();
    fireEvent.change(screen.getByRole("textbox", { name: "Type RIC-DEC26 to confirm" }), { target: { value: "RIC-DEC26" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByText(/This trip has expenses/)).toBeInTheDocument();
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("Escape and Cancel close it", () => {
    open();
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Type RIC-DEC26 to confirm" }), { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete trip" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("stays open while the delete is pending", async () => {
    let resolve!: (v: { ok: false; error: string }) => void;
    vi.mocked(deleteTripAction).mockReturnValue(new Promise((r) => (resolve = r)));
    open();
    const input = screen.getByRole("textbox", { name: "Type RIC-DEC26 to confirm" });
    fireEvent.change(input, { target: { value: "RIC-DEC26" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    fireEvent.keyDown(input, { key: "Escape" });
    fireEvent.click(screen.getByRole("alertdialog").parentElement!);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    resolve({ ok: false, error: "late error" });
    expect(await screen.findByText("late error")).toBeInTheDocument();
  });

  it("shows the refusal as a wrapping alert", async () => {
    vi.mocked(deleteTripAction).mockResolvedValue({ ok: false, error: "This trip has expenses or driver costs recorded." });
    open();
    fireEvent.change(screen.getByRole("textbox", { name: "Type RIC-DEC26 to confirm" }), { target: { value: "RIC-DEC26" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This trip has expenses");
    expect(alert.className).not.toContain("truncate");
  });

  it("names the trip in the rename button and keeps tap targets and width in check", () => {
    render(<RenameTrip tripKey="RIC-DEC26" title="Old" />);
    const btn = screen.getByRole("button", { name: "Rename trip: Old" });
    // Not on a phone, where the dates sit right under the name.
    expect(btn.className).toContain("[@media(hover:none)]:min-[601px]:min-h-11");
    fireEvent.click(btn);
    expect(screen.getByRole("textbox", { name: "Trip name" }).className).toContain("max-w-[60vw]");
  });

  it("the Delete trip button has a phone-sized tap target", () => {
    render(<DeleteTrip tripKey="RIC-DEC26" title="Goodme Brazil" />);
    expect(screen.getByRole("button", { name: "Delete trip" }).className).toContain("[@media(hover:none)]:min-h-11");
  });
});

describe("TripMenuActions", () => {
  it("offers Rename key and Delete trip side by side, tap-sized, Delete in red", () => {
    render(<TripMenuActions tripKey="RIC-DEC26" title="Goodme Brazil" />);
    const rename = screen.getByRole("button", { name: "Rename key" });
    const remove = screen.getByRole("button", { name: "Delete trip" });
    for (const row of [rename, remove]) expect(row.className).toContain("[@media(hover:none)]:min-h-11");
    const pair = rename.parentElement!.parentElement!;
    expect(pair.className).toContain("grid-cols-2");
    expect(pair).toContainElement(remove);
    expect(remove.className).toContain("text-cal-error-ink");
    expect(rename.className).not.toContain("text-cal-error-ink");
  });

  it("Rename key opens its form under the row, Delete trip its dialog", () => {
    render(<TripMenuActions tripKey="RIC-DEC26" title="Goodme Brazil" />);
    fireEvent.click(screen.getByRole("button", { name: "Rename key" }));
    expect(screen.getByRole("textbox", { name: "New trip key" })).toHaveValue("RIC-DEC26");
    fireEvent.click(screen.getByRole("button", { name: "Delete trip" }));
    expect(screen.getByRole("alertdialog", { name: "Delete Goodme Brazil" })).toHaveAttribute("aria-modal", "true");
  });
});
