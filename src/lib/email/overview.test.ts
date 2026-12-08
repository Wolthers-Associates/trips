import { describe, expect, it } from "vitest";
import { item, johJohTrip } from "@/test/trip-fixture";
import type { DayWeather } from "@/lib/weather/format";
import { makeDefaultIntro, renderOverviewEmail } from "./overview";


const gruZrh = () => item({
  id: "fl1", kind: "flight", day: "2026-09-14", startMin: 21 * 60 + 40, endDay: "2026-09-15", endMin: 13 * 60 + 5,
  title: "Flight GRU → ZRH", subtitle: "LX 93", bookingRef: "XK4P2L", zone: "America/Sao_Paulo", toZone: "Europe/Zurich",
  place: { label: "GRU", lat: -23.4356, lng: -46.4731, town: "Guarulhos" }, toPlace: { label: "ZRH", lat: 47.4582, lng: 8.5555, town: "Kloten" },
});
const LINE = "Leaves 21:40 São Paulo time · lands Tue 15 Sep 13:05 Zürich time · 10h 25";
const overseas = (over = {}) => johJohTrip({ startDate: "2026-09-14", endDate: "2026-09-15", items: [gruZrh()], ...over });

const opts = { intro: "Hi", onlineUrl: "https://trips.wolthers.com/trips/JOH-JUL27", mapUrl: "https://trips.wolthers.com/trips/JOH-JUL27/map.png" };

describe("makeDefaultIntro", () => {
  it("greets the travellers by first name", () => {
    const tail = "Here's a first proposal. Tell us what you'd like to change before we confirm with the suppliers.";
    expect(makeDefaultIntro(["Thomas", "Roger"])).toBe(`Hi Thomas, hi Roger. ${tail}`);
    expect(makeDefaultIntro(["Thomas"])).toBe(`Hi Thomas. ${tail}`);
    expect(makeDefaultIntro([])).toBe(`Hi all. ${tail}`);
  });
});

describe("renderOverviewEmail", () => {
  it("follows the agreed layout", () => {
    const trip = johJohTrip();
    trip.items[2].notes = "call João";
    const { html, text, subject } = renderOverviewEmail(trip, opts);
    expect(subject).toBe("Joh Joh origin trip · draft itinerary");
    expect(html).toContain("WOLTHERS ASSOCIATES");
    expect(html).toContain("JOH-JUL27");
    expect(html).toContain(opts.onlineUrl);
    expect(html.indexOf("JOH-JUL27")).toBeLessThan(html.indexOf("Day 1 · Tue 6 Jul"));
    expect(text).toContain("Tue 6 – Fri 9 Jul · 4 days · 3 visits · ~630 km by road");
    expect(text).toContain("Depart Santos (Imigrantes, Bandeirantes, Anhanguera)");
    expect(text).toContain("Drive 5h 30 · 440 km");
    expect(text).toContain("Depart for Varginha (Fernão Dias)");
    expect(text).toContain("Overnight · Hotel Guaxupé");
    expect(html).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(html.lastIndexOf("map.png")).toBeGreaterThan(html.lastIndexOf("Day "));
    expect(html).not.toContain("call João");
    expect(text).not.toContain("call João");
  });

  it("escapes trip text", () => {
    const { html } = renderOverviewEmail(johJohTrip({ title: "<script>alert(1)</script>" }), opts);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("leaves declined visits out", () => {
    const trip = johJohTrip();
    trip.items[6].status = "declined";
    expect(renderOverviewEmail(trip, opts).text).not.toContain("Exporter");
  });

  it("labels groups on days where the trip splits", () => {
    const trip = johJohTrip({ groups: [{ id: "g1", name: "Car 1" }, { id: "g2", name: "Car 2" }] });
    trip.items[4].groupId = "g2";
    const { text } = renderOverviewEmail(trip, opts);
    expect(text).toContain("Car 1");
    expect(text).toContain("Car 2");
  });

  it("names who hosts a visit, in text and HTML", () => {
    const trip = johJohTrip();
    trip.items[2].subtitle = "Patrocínio";
    trip.items[2].hostName = "João Silva";
    trip.items[2].startMin = 840;
    trip.items[2].endMin = 960;
    const { html, text } = renderOverviewEmail(trip, opts);
    expect(text).toContain("Patrocínio (2h) · Hosted by João Silva");
    expect(html).toContain("Patrocínio (2h) · Hosted by João Silva");
  });

  it("lists a visit's suggested programme under it", () => {
    const trip = johJohTrip();
    Object.assign(trip.items[2], { startMin: 540, endMin: 1080, programme: [{ at: 0, label: "Quality department", person: "Paulo Souza" }, { at: 180, label: "Lunch", person: null }, { at: 270, label: "Presentations", person: null }] });
    const { html, text } = renderOverviewEmail(trip, opts);
    expect(text).toContain("09:00–12:00 Quality department, with Paulo Souza");
    expect(text).toContain("12:00–13:30 Lunch");
    expect(html).toContain("13:30–18:00 Presentations");
  });

  it("lists a pickup with its town unless the title already has it", () => {
    const place = (town: string) => ({ label: town, lat: 0, lng: 0, town });
    const a = johJohTrip({ items: [item({ kind: "start", startMin: 300, endMin: 315, title: "Pick up · Hotel Unique", place: place("São Paulo") })] });
    expect(renderOverviewEmail(a, opts).text).toContain("05:00 Pick up · Hotel Unique, São Paulo");
    const b = johJohTrip({ items: [item({ kind: "start", startMin: 300, endMin: 315, title: "Pick up · Tivoli São Paulo", place: place("São Paulo") })] });
    const text = renderOverviewEmail(b, opts).text;
    expect(text).toContain("05:00 Pick up · Tivoli São Paulo");
    expect(text).not.toContain("Tivoli São Paulo, São Paulo");
  });

  describe("weather", () => {
    const w: DayWeather = { condition: "Light rain", kind: "rain", highC: 27, lowC: 18, rainPercent: 60 };
    const credit = "Source: Includes weather data from Google.";

    it("puts the condition and forecast on the day heading, with no icon", () => {
      const { html, text } = renderOverviewEmail(johJohTrip(), { ...opts, weather: { "2027-07-06": w } });
      expect(html).toContain("Light rain · 27° / 18° · 60% rain");
      expect(html).not.toMatch(/<svg/);
      expect(html.match(/<img/g)).toHaveLength(1);
      expect(text).toContain("Day 1 · Tue 6 Jul · Light rain · 27° / 18° · 60% rain");
    });

    it("never leaves a doubled separator when Google had no description", () => {
      const { html, text } = renderOverviewEmail(johJohTrip(), { ...opts, weather: { "2027-07-06": { ...w, condition: "Rain" } } });
      expect(html).not.toMatch(/·\s+·/);
      expect(text).not.toMatch(/·\s+·/);
    });

    it("ends the day list with the credit, once", () => {
      const { html, text } = renderOverviewEmail(johJohTrip(), { ...opts, weather: { "2027-07-06": w } });
      expect(html.split(credit)).toHaveLength(2);
      expect(html.indexOf(credit)).toBeGreaterThan(html.lastIndexOf("Day "));
      expect(html.indexOf(credit)).toBeLessThan(html.lastIndexOf("map.png"));
      expect(text.split(credit)).toHaveLength(2);
      expect(text.indexOf(credit)).toBeGreaterThan(text.lastIndexOf("Day "));
      expect(text.indexOf(credit)).toBeLessThan(text.indexOf("Route map:"));
    });

    it("escapes the condition", () => {
      const { html } = renderOverviewEmail(johJohTrip(), { ...opts, weather: { "2027-07-06": { ...w, condition: "<b>x</b>" } } });
      expect(html).not.toContain("<b>x</b>");
      expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
    });

    it("is identical to today's output without weather", () => {
      const base = renderOverviewEmail(johJohTrip(), opts);
      expect(renderOverviewEmail(johJohTrip(), { ...opts, weather: {} })).toEqual(base);
      expect(base.html).not.toContain(credit);
      expect(base.text).not.toContain(credit);
    });
  });
});

describe("renderOverviewEmail with a flight", () => {
  it("lists the flight on both days, counts it, and shows the booking ref", () => {
    const { text, html } = renderOverviewEmail(overseas(), opts);
    expect(text).toContain("1 flight");
    expect(text).not.toContain("1 flights");
        expect(text).toContain(LINE);
    expect(text).toContain("XK4P2L");
    expect(html).toContain("<b>Flight GRU → ZRH</b>");
    expect(text.match(/Flight GRU → ZRH/g)).toHaveLength(1);
    expect(text).toContain("Lands 13:05 at ZRH (flight from GRU)");
  });

  it("writes an event as title, organiser and range, and leaves walks out of the drive time", () => {
    const ev = item({ kind: "event", day: "2026-09-14", startMin: 540, endMin: 1020, title: "Expo", subtitle: "SCA" });
    const { text } = renderOverviewEmail(overseas({ items: [ev] }), opts);
    expect(text).toContain("Expo · SCA · 09:00–17:00");
    expect(text).not.toContain("flight");
  });
});
