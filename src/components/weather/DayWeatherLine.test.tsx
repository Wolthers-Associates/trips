import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { DayWeather, WeatherKind } from "@/lib/weather/format";
import DayWeatherLine from "./DayWeatherLine";

const w = (kind: WeatherKind = "rain"): DayWeather => ({ condition: "Light rain", kind, highC: 27, lowC: 18, rainPercent: 60 });

describe("DayWeatherLine", () => {
  it("shows the temperatures and the chance of rain, with the condition as the icon's name", () => {
    render(<DayWeatherLine weather={w()} />);
    expect(screen.getByText("27° / 18° · 60% rain")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Light rain" })).toBeInTheDocument();
  });

  it("draws a line icon in the text colour, never an image", () => {
    const { container } = render(<DayWeatherLine weather={w()} />);
    const svg = screen.getByRole("img", { name: "Light rain" });
    expect(svg.tagName.toLowerCase()).toBe("svg");
    expect(svg).toHaveAttribute("stroke", "currentColor");
    expect(svg).toHaveAttribute("fill", "none");
    expect(container.querySelector("img")).toBeNull();
  });

  it("draws a different icon for each kind", () => {
    const kinds: WeatherKind[] = ["sun", "partly", "cloud", "rain", "storm"];
    const drawn = kinds.map((k) => {
      const { container, unmount } = render(<DayWeatherLine weather={w(k)} />);
      const html = container.querySelector("svg")!.innerHTML;
      unmount();
      return html;
    });
    expect(new Set(drawn).size).toBe(5);
  });

  it("can shrink: the text truncates and the icon stays put", () => {
    const { container } = render(<DayWeatherLine weather={w()} />);
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.className).toContain("min-w-0");
    expect(screen.getByText("27° / 18° · 60% rain").className).toMatch(/min-w-0.*truncate|truncate.*min-w-0/);
    expect(screen.getByRole("img", { name: "Light rain" }).getAttribute("class") ?? "").toContain("flex-none");
  });
});
