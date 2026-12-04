import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/app/trips/[key]/actions", () => ({ renameTripKeyAction: vi.fn(), setStageAction: vi.fn() }));

import { renameTripKeyAction, setStageAction } from "@/app/trips/[key]/actions";
import { RenameKey, StageSelect } from "./StageControl";

const LONG = "This trip key is already used by another trip, choose a different one please";

// The header is one line from 1024px: a long error must not push "Email overview" off the card.
describe("staff controls' errors", () => {
  it("StageSelect shows a short, truncated error with the full text on hover", async () => {
    vi.mocked(setStageAction).mockResolvedValue({ ok: false, error: LONG });
    render(<StageSelect tripKey="JOH-JUL27" stage="draft" />);
    fireEvent.change(screen.getByRole("combobox", { name: /^Stage/ }), { target: { value: "sent" } });
    const error = await screen.findByText(LONG);
    expect(error).toHaveAttribute("title", LONG);
    expect(error).toHaveClass("truncate");
  });

  it("RenameKey does the same", async () => {
    vi.mocked(renameTripKeyAction).mockResolvedValue({ ok: false, error: LONG });
    render(<RenameKey tripKey="JOH-JUL27" />);
    fireEvent.click(screen.getByRole("button", { name: "Rename key" }));
    fireEvent.click(screen.getByRole("button", { name: "Save key" }));
    const error = await screen.findByText(LONG);
    expect(error).toHaveAttribute("title", LONG);
    expect(error).toHaveClass("truncate");
  });
});
