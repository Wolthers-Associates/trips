import { beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import AppBar from "./AppBar";

function renderBar() {
  render(<AppBar current="trips" name="Daniel Wolthers" theme="auto" />);
}

const openPanel = () => fireEvent.click(screen.getByRole("button", { name: /Daniel/ }));

beforeEach(() => {
  document.documentElement.className = "";
  document.cookie = "trips_theme=; Path=/; Max-Age=0";
});

describe("AppBar", () => {
  it("marks the current section and links Companies to sys", () => {
    renderBar();
    expect(screen.getByRole("link", { name: "Trips" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Companies" })).toHaveAttribute("href", "https://sys.wolthers.com/companies");
    for (const label of ["Fleet", "Files"]) {
      expect(screen.queryByRole("link", { name: label })).toBeNull();
      expect(screen.getByText(label)).toHaveAttribute("aria-disabled", "true");
      expect(screen.getByText(label)).toHaveAttribute("title", "Coming soon");
    }
  });

  it("shows initials on the button", () => {
    renderBar();
    expect(screen.getByRole("button", { name: /Daniel/ })).toHaveTextContent("DW");
  });

  it("opens the user panel from the initials and closes it on Escape or a click outside", () => {
    renderBar();
    openPanel();
    const panel = screen.getByRole("dialog", { name: "Account" });
    expect(panel).toHaveTextContent("Daniel Wolthers");
    expect(panel).toHaveTextContent("Wolthers staff");
    expect(panel).toHaveTextContent("Appearance");
    expect(screen.getByRole("button", { name: /Daniel/ })).toHaveAttribute("aria-expanded", "true");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Account" })).toBeNull();

    openPanel();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog", { name: "Account" })).toBeNull();
  });

  it("switches the theme at once and remembers it", () => {
    renderBar();
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement).toHaveClass("dark");
    expect(document.cookie).toContain("trips_theme=dark");
    expect(screen.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Auto" }));
    expect(document.documentElement).not.toHaveClass("dark");
    expect(document.documentElement).not.toHaveClass("light");
    expect(document.cookie).not.toContain("trips_theme");
  });

  it("links Profile to sys and signs out with a POST", () => {
    renderBar();
    openPanel();
    expect(screen.getByRole("link", { name: "Profile" })).toHaveAttribute("href", "https://sys.wolthers.com/settings");
    const signOut = screen.getByRole("button", { name: "Sign out" });
    expect(signOut).toHaveAttribute("type", "submit");
    expect(signOut.closest("form")).toHaveAttribute("method", "post");
    expect(signOut.closest("form")).toHaveAttribute("action", "/auth/signout");
  });

  it("clears every unsent note kept on this device as the sign-out goes, so the next person here can't get them", () => {
    localStorage.setItem("trips:note-draft:aaaaaaaaaaaaaaaa:new:i1", "{}");
    localStorage.setItem("trips:note-draft:bbbbbbbbbbbbbbbb:edit:n1", "{}");
    localStorage.setItem("other:key", "kept");
    renderBar();
    openPanel();
    fireEvent.submit(screen.getByRole("button", { name: "Sign out" }).closest("form")!);
    expect(Object.keys({ ...localStorage })).toEqual(["other:key"]);
    localStorage.clear();
  });

  it("a client sees only Trips in the menu, their email in the panel, and no Profile link", () => {
    render(<AppBar current="trips" name="Thomas Johansson" email="thomas@johjoh.com" audience="client" theme="auto" />);
    expect(screen.getByRole("link", { name: "Trips" })).toBeInTheDocument();
    for (const label of ["Fleet", "Companies", "Files"]) expect(screen.queryByText(label)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Thomas/ }));
    const panel = screen.getByRole("dialog", { name: "Account" });
    expect(panel).toHaveTextContent("Thomas Johansson");
    expect(panel).toHaveTextContent("thomas@johjoh.com");
    expect(panel).not.toHaveTextContent("Wolthers staff");
    expect(screen.queryByRole("link", { name: "Profile" })).toBeNull();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });
});
