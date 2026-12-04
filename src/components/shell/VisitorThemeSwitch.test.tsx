import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import VisitorBar from "./VisitorBar";
import VisitorThemeSwitch from "./VisitorThemeSwitch";

beforeEach(() => {
  document.documentElement.className = "";
  document.cookie = "trips_theme=; Path=/; Max-Age=0";
});

describe("VisitorThemeSwitch", () => {
  it("offers Light, Dark and Auto as icon buttons, with the current one pressed", () => {
    render(<VisitorThemeSwitch initial="auto" />);
    expect(screen.getByRole("button", { name: "Light" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Auto" })).toHaveAttribute("aria-pressed", "true");
  });

  it("switches to Dark at once and marks it pressed", () => {
    render(<VisitorThemeSwitch initial="auto" />);
    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement).toHaveClass("dark");
    expect(document.cookie).toContain("trips_theme=dark");
    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Auto" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("VisitorBar", () => {
  it("shows the logo, linking nowhere, and the theme switch", () => {
    render(<VisitorBar theme="light" />);
    expect(screen.getByAltText("Wolthers & Associates").closest("a")).toBeNull();
    expect(screen.getByRole("button", { name: "Light" })).toHaveAttribute("aria-pressed", "true");
  });
});
