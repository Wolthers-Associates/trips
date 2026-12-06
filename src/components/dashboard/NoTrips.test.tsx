import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import NoTrips from "./NoTrips";

describe("NoTrips", () => {
  it("signs out with a POST, clearing every unsent note kept on this device first", () => {
    localStorage.setItem("trips:note-draft:aaaaaaaaaaaaaaaa:new:i1", "{}");
    localStorage.setItem("other:key", "kept");
    render(<NoTrips />);
    const form = screen.getByRole("button", { name: "Sign out" }).closest("form")!;
    expect(form).toHaveAttribute("method", "post");
    expect(form).toHaveAttribute("action", "/auth/signout");
    fireEvent.submit(form);
    expect(Object.keys({ ...localStorage })).toEqual(["other:key"]);
    localStorage.clear();
  });
});
