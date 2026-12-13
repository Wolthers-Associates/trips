import { describe, expect, it } from "vitest";
import { dashboardTrip, sampleCards } from "@/test/dashboard-fixture";
import { describeWhen, initials, matchesSearch, sortCards, splitCards, toTripCard, type DashboardItem } from "./dashboard-model";

const T = "2026-12-03";
const NOW = new Date("2026-12-03T12:00:00Z");

const night = (town: string | null, day: string, title = `Overnight · ${town}`): DashboardItem => ({
  kind: "overnight", day, title, town, lat: -21, lng: -46, distanceM: null, status: null, hosts: [],
});
const visitWith = (status: "confirmed" | "declined" | "proposed"): DashboardItem => ({
  kind: "visit", day: "2026-12-13", title: "Supplier", town: null, lat: null, lng: null, distanceM: null, status, hosts: [],
});

describe("describeWhen", () => {
  it("counts days for two weeks or less", () => {
    expect(describeWhen("2026-12-04", "2026-12-06", T)).toEqual({ phase: "upcoming", label: "Tomorrow", fill: 0 });
    expect(describeWhen("2026-12-13", "2026-12-18", T).label).toBe("In 10 days");
    expect(describeWhen("2026-12-17", "2026-12-18", T).label).toBe("In 14 days");
  });

  it("counts whole weeks from over two weeks until two calendar months", () => {
    expect(describeWhen("2026-12-18", "2026-12-19", T).label).toBe("In 2 weeks");
    expect(describeWhen("2027-01-18", "2027-01-22", T).label).toBe("In 6 weeks");
    expect(describeWhen("2027-02-02", "2027-02-05", T).label).toBe("In 8 weeks");
  });

  it("counts whole calendar months from two months out", () => {
    expect(describeWhen("2027-02-03", "2027-02-05", T).label).toBe("In 2 months");
    expect(describeWhen("2027-02-08", "2027-02-12", T).label).toBe("In 2 months");
    expect(describeWhen("2027-05-02", "2027-05-04", T).label).toBe("In 4 months");
  });

  it("clamps to the end of a short month", () => {
    expect(describeWhen("2027-02-28", "2027-03-02", "2026-12-31").label).toBe("In 2 months");
    expect(describeWhen("2027-02-27", "2027-03-02", "2026-12-31").label).toBe("In 8 weeks");
  });

  it("shows the day of a trip on the road, including its first and last day", () => {
    expect(describeWhen("2026-12-01", "2026-12-05", T)).toEqual({ phase: "ongoing", label: "Day 3 of 5", fill: 0.6 });
    expect(describeWhen("2026-12-03", "2026-12-05", T).label).toBe("Day 1 of 3");
    expect(describeWhen("2026-11-29", "2026-12-03", T).phase).toBe("ongoing");
  });

  it("calls a trip completed once its last day has passed", () => {
    expect(describeWhen("2026-11-28", "2026-12-02", T)).toEqual({ phase: "past", label: "Completed", fill: 1 });
  });
});

describe("toTripCard", () => {
  const card = toTripCard(dashboardTrip(), NOW);

  it("lists the overnight towns in order with their nights", () => {
    expect(card.route).toMatchObject([
      { town: "Guaxupé", nights: 2 },
      { town: "Varginha", nights: 1 },
      { town: "Carmo de Minas", nights: 2 },
    ]);
    expect(card.route[0].days).toEqual(["2026-12-13", "2026-12-14"]);
    expect(card.route[0].lat).toBe(-21.3);
  });

  it("names a night without a town by its title", () => {
    const c = toTripCard(dashboardTrip({ items: [night(null, "2026-12-13", "Overnight · Santos")] }), NOW);
    expect(c.route).toMatchObject([{ town: "Santos", nights: 1 }]);
  });

  it("counts a night once when two groups sleep in the same town", () => {
    const c = toTripCard(dashboardTrip({ items: [night("Guaxupé", "2026-12-13"), night("Guaxupé", "2026-12-13")] }), NOW);
    expect(c.route).toMatchObject([{ town: "Guaxupé", nights: 1 }]);
  });

  it("counts one town however its accents are written", () => {
    const c = toTripCard(dashboardTrip({ items: [night("Guaxupé", "2026-12-14"), night("Guaxupe", "2026-12-15")] }), NOW);
    expect(c.route).toMatchObject([{ town: "Guaxupé", nights: 2 }]);
  });

  it("leaves walks out of the driving", () => {
    const leg = (title: string, distanceM: number): DashboardItem => ({
      kind: "drive", day: "2026-12-13", title, town: null, lat: null, lng: null, distanceM, status: null, hosts: [],
    });
    const c = toTripCard(dashboardTrip({ items: [leg("Depart for Zürich HB", 12_000), leg("Walk to Zürich", 800)] }), NOW);
    expect(c.driveM).toBe(12_000);
  });

  it("adds up the driving, dates and days", () => {
    expect(card.driveM).toBe(1_140_000);
    expect(card.planned).toBe(true);
    expect(card.dates).toBe("13 – 18 Dec 2026");
    expect(card.shortDates).toBe("13 – 18 Dec");
    expect(card.dayCount).toBe(6);
    expect(card.when.label).toBe("In 10 days");
  });

  it("is not planned with only nights and no visits or drives", () => {
    expect(toTripCard(dashboardTrip({ items: [night("Guaxupé", "2026-12-13")] }), NOW).planned).toBe(false);
  });

  it("summarises the visits", () => {
    expect(card.visits).toEqual({ total: 6, confirmed: 4, declined: 0, label: "4/6 confirmed" });
    const mixed = [visitWith("confirmed"), visitWith("confirmed"), visitWith("declined"), visitWith("proposed"), visitWith("proposed")];
    expect(toTripCard(dashboardTrip({ items: mixed }), NOW).visits.label).toBe("2/5 · 1 declined");
    expect(toTripCard(dashboardTrip({ items: [] }), NOW).visits.label).toBe("No visits yet");
  });

  it("just counts the visits of a past trip", () => {
    const past = { startDate: "2026-09-14", endDate: "2026-09-19" };
    const seven = Array.from({ length: 7 }, () => visitWith("confirmed"));
    expect(toTripCard(dashboardTrip({ ...past, items: seven }), NOW).visits.label).toBe("7 visits");
    expect(toTripCard(dashboardTrip({ ...past, items: [visitWith("confirmed")] }), NOW).visits.label).toBe("1 visit");
  });

  it("names up to three guests by first name", () => {
    expect(card.guests).toEqual({ count: 2, label: "2 guests · Thomas, Roger" });
    expect(toTripCard(dashboardTrip({ guests: ["Kate Morgan"] }), NOW).guests.label).toBe("1 guest · Kate");
    expect(toTripCard(dashboardTrip({ guests: ["A", "B", "C", "D"] }), NOW).guests.label).toBe("4 guests");
    expect(toTripCard(dashboardTrip({ guests: [] }), NOW).guests.label).toBe("No guests");
  });

  it("joins the clients' names", () => {
    expect(toTripCard(dashboardTrip({ clients: ["Swiss Coffee Co.", "Joh Joh"] }), NOW).client).toBe("Swiss Coffee Co., Joh Joh");
    expect(toTripCard(dashboardTrip({ clients: [] }), NOW).client).toBe("");
  });

  it("gives staff their initials", () => {
    expect(card.staff[0]).toEqual({ name: "Daniel Wolthers", initials: "DW" });
    expect(initials("Roger")).toBe("R");
    expect(initials("ana maria souza")).toBe("AS");
  });

  it("follows the clock where the trip is", () => {
    const now = new Date("2026-10-27T01:30:00Z");
    const ending = { startDate: "2026-10-24", endDate: "2026-10-26" };
    const amsterdam = { label: "Amsterdam", lat: 52.37, lng: 4.9 };
    expect(toTripCard(dashboardTrip({ ...ending, startPlace: amsterdam, items: [] }), now).when.phase).toBe("past");
    expect(toTripCard(dashboardTrip({ ...ending, items: [] }), now).when.phase).toBe("ongoing");
  });
});

describe("matchesSearch", () => {
  const card = toTripCard(dashboardTrip(), NOW);

  it("matches everything when the search is empty", () => {
    expect(matchesSearch(card, "")).toBe(true);
    expect(matchesSearch(card, "   ")).toBe(true);
  });

  it("ignores accents and case", () => {
    expect(matchesSearch(card, "guaxupe")).toBe(true);
    expect(matchesSearch(card, "COOXUPE")).toBe(true);
  });

  it("finds a supplier by its trade name when the visit carries the legal name", () => {
    const legal = dashboardTrip({
      items: [{ kind: "visit", day: "2026-12-13", title: "Coop. Regional de Cafeicultores Ltda", town: null, lat: null, lng: null,
        distanceM: null, status: "proposed", hosts: ["Cooxupé", "Coop. Regional de Cafeicultores Ltda"] }],
    });
    expect(matchesSearch(toTripCard(legal, NOW), "cooxupe")).toBe(true);
  });

  it("finds the key, and needs every word to match", () => {
    expect(matchesSearch(card, "joh-dec")).toBe(true);
    expect(matchesSearch(card, "joh varginha")).toBe(true);
    expect(matchesSearch(card, "joh franca")).toBe(false);
  });
});

describe("splitCards", () => {
  it("puts trips on the road first, then by start date, and the most recent past trip first", () => {
    const cards = sampleCards(NOW);
    const { current, past } = splitCards([...cards].reverse());
    expect(current.map((c) => c.key)).toEqual(["SWC-DEC26", "JOH-DEC26", "NRD-JAN27", "BHC-FEB27"]);
    expect(past.map((c) => c.key)).toEqual(["JOH-SEP26", "FWS-AUG26"]);
  });
});

describe("sortCards", () => {
  const { current } = splitCards(sampleCards(NOW));

  it("orders stages from draft to confirmed", () => {
    expect(sortCards(current, "stage", "asc").map((c) => c.stage)).toEqual(["draft", "sent", "approved", "confirmed"]);
  });

  it("puts the most comments first when descending", () => {
    expect(sortCards(current, "comments", "desc").map((c) => c.comments)).toEqual([4, 3, 1, 0]);
  });

  it("sorts dates by start date and keeps ties in order", () => {
    expect(sortCards(current, "dates", "desc").map((c) => c.key)).toEqual(["BHC-FEB27", "NRD-JAN27", "JOH-DEC26", "SWC-DEC26"]);
    const twins = [current[1], { ...current[1], key: "TWIN" }];
    expect(sortCards(twins, "dates", "asc").map((c) => c.key)).toEqual(["JOH-DEC26", "TWIN"]);
  });
});
