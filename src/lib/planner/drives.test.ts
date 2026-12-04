import { describe, expect, it } from "vitest";
import { item } from "@/test/trip-fixture";
import { legKey } from "@/lib/routing/point-key";
import type { Leg } from "@/lib/routing/google";
import { layoutDrives } from "./drives";

const leg = (minutes: number, km: number): Leg => ({ distanceM: km * 1000, durationS: minutes * 60, roadNames: ["Fernão Dias"], polyline: "p", isEstimate: false });
const farm = { label: "Farm", lat: -21.35, lng: -46.6, town: "Guaxupé" };
const exporter = { label: "Exporter", lat: -21.55, lng: -45.43, town: "Varginha" };
const hotel = { label: "Hotel", lat: -21.3, lng: -46.7, town: "Guaxupé" };

const visits = [
  item({ id: "a", kind: "visit", startMin: 480, endMin: 600, title: "Farm", place: farm }),
  item({ id: "b", kind: "visit", startMin: 810, endMin: 990, title: "Exporter", place: exporter }),
];

describe("layoutDrives", () => {
  it("drives from the end of one visit towards the next", () => {
    const legs = new Map([[legKey(farm, exporter), leg(165, 190)]]);
    const drives = layoutDrives(visits, null, null, legs);
    expect(drives).toHaveLength(1);
    expect(drives[0]).toMatchObject({ kind: "drive", startMin: 600, endMin: 765, title: "Depart for Varginha", roadNames: ["Fernão Dias"] });
  });

  it("adds a morning drive that arrives for the first visit", () => {
    const legs = new Map([[legKey(hotel, farm), leg(30, 25)], [legKey(farm, exporter), leg(165, 190)]]);
    const drives = layoutDrives(visits, hotel, null, legs);
    expect(drives[0]).toMatchObject({ startMin: 450, endMin: 480, title: "Depart Guaxupé" });
  });

  it("adds the final drive home and skips hops under 2 km", () => {
    const santos = { label: "Santos", lat: -23.96, lng: -46.33 };
    const legs = new Map([[legKey(farm, exporter), leg(2, 0.5)], [legKey(exporter, santos), leg(330, 400)]]);
    const drives = layoutDrives(visits, null, santos, legs);
    expect(drives).toHaveLength(1);
    expect(drives[0]).toMatchObject({ startMin: 990, endMin: 1320, title: "Depart for Santos" });
  });

  it("no drive leaves a finish or enters a start", () => {
    const a = { label: "A", lat: -21.3, lng: -46.7, town: "Guaxupé" };
    const f = { label: "F", lat: -23.43, lng: -46.47, town: "Guarulhos" };
    const b = { label: "B", lat: -21.55, lng: -45.43, town: "Varginha" };
    const legs = new Map([[legKey(a, f), leg(60, 50)], [legKey(f, b), leg(60, 50)], [legKey(a, b), leg(60, 50)]]);
    const A = item({ id: "a", kind: "visit", startMin: 540, endMin: 660, place: a });
    const B = item({ id: "b", kind: "visit", startMin: 900, endMin: 1020, place: b });
    const fin = item({ id: "f", kind: "finish", startMin: 720, endMin: 735, place: f });
    const out = layoutDrives([A, fin, B], null, null, legs);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ title: "Depart for Guarulhos", sort: 1 });

    const S = item({ id: "s", kind: "start", startMin: 840, endMin: 855, place: f });
    const out2 = layoutDrives([A, S, B], null, null, new Map([[legKey(a, f), leg(60, 50)], [legKey(f, b), leg(60, 50)]]));
    expect(out2).toHaveLength(1);
    expect(out2[0]).toMatchObject({ title: "Depart for Varginha", sort: 2 });
  });
});
