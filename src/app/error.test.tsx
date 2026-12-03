import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));

import TripsError from "./error";

describe("the main page's error screen", () => {
  it("reloads the trips when Try again is clicked, rather than showing the same error again", () => {
    const reset = vi.fn();
    render(<TripsError error={new Error("DASHBOARD_READ_FAILED")} reset={reset} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refresh).toHaveBeenCalled();
    expect(reset).toHaveBeenCalled();
  });
});
