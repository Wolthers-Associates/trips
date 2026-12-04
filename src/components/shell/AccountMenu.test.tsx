import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import AccountMenu from "./AccountMenu";

describe("AccountMenu", () => {
  it("opens on click and closes on Escape", () => {
    render(<AccountMenu current="trips" name="Daniel Wolthers" theme="auto" />);
    expect(screen.queryByRole("dialog", { name: "Account" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Daniel/ }));
    expect(screen.getByRole("dialog", { name: "Account" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Account" })).toBeNull();
  });
});
