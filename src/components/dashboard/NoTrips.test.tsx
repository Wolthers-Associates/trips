import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import NoTrips from "./NoTrips";

describe("NoTrips", () => {
  it("signs out with a POST, clearing every unsent note kept on this device first", async () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    localStorage.setItem("trips:note-draft:aaaaaaaaaaaaaaaa:new:i1", "{}");
    localStorage.setItem("other:key", "kept");
    render(<NoTrips />);
    const form = screen.getByRole("button", { name: "Sign out" }).closest("form")!;
    expect(form).toHaveAttribute("method", "post");
    expect(form).toHaveAttribute("action", "/auth/signout");
    fireEvent.submit(form);
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
    expect(Object.keys({ ...localStorage })).toEqual(["other:key"]);
    localStorage.clear();
    submit.mockRestore();
  });
});
