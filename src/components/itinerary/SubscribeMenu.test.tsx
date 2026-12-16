import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import SubscribeMenu from "./SubscribeMenu";

const FEED = "https://trips.wolthers.com/trips/JOH-JUL27/calendar.ics";
const clipboard = (writeText: () => Promise<void>) => Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

describe("SubscribeMenu", () => {
  it("links each calendar to the trip's feed", () => {
    render(<SubscribeMenu tripKey="JOH-JUL27" />);
    const href = (name: string) => screen.getByText(name).getAttribute("href")!;
    expect(href("iPhone, iPad or Mac")).toBe(FEED.replace("https:", "webcal:"));
    expect(new URL(href("Google Calendar")).searchParams.get("cid")).toBe(FEED.replace("https:", "webcal:"));
    expect(new URL(href("Outlook")).searchParams.get("url")).toBe(FEED);
  });

  it("copies the link, and shows it when the browser won't copy", async () => {
    const write = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("no"));
    clipboard(write);
    render(<SubscribeMenu tripKey="JOH-JUL27" />);
    fireEvent.click(screen.getByText("Copy calendar link"));
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    expect(write).toHaveBeenCalledWith(FEED);
    fireEvent.click(screen.getByText("Link copied"));
    expect(await screen.findByText(FEED)).toBeInTheDocument();
  });
});
