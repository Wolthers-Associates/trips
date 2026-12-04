import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import TripHeader from "./TripHeader";

describe("TripHeader", () => {
  it("has the logo, and the slim bar hidden until the header scrolls away", () => {
    render(<TripHeader title="Brazil coffee trip" dates="13 Dec - 18 Dec" account={null} theme="auto" />);
    expect(screen.getByAltText("Wolthers & Associates")).toBeInTheDocument();
    const slim = screen.getByTestId("slim-bar");
    expect(slim).toHaveAttribute("aria-hidden", "true");
    expect(slim).toHaveClass("invisible", "fixed", "h-11", "z-40");
    expect(screen.getByRole("button", { name: "Light" })).toBeInTheDocument();
  });

  it("uses only theme tokens for colour", () => {
    const src = readFileSync(path.join(__dirname, "TripHeader.tsx"), "utf8");
    expect(src.match(/#[0-9a-fA-F]{3,8}\b/)).toBeNull();
    expect(src.match(/\b(?:bg|text|border|ring|divide|fill|stroke|shadow)-(?:gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black)\b/)).toBeNull();
  });
});
