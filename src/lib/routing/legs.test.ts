import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, computeAlternatives: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("./google", () => ({ computeAlternatives: h.computeAlternatives }));

import { getLeg, legCacheKey } from "./legs";

const santos = { lat: -23.9608, lng: -46.3336 };
const guaxupe = { lat: -21.305, lng: -46.7128 };

describe("getLeg", () => {
  beforeEach(() => {
    h.computeAlternatives.mockReset();
  });

  it("falls back to a flagged straight-line estimate when Google fails, without caching it", async () => {
    const fake = fakeAdmin({ route_leg_cache: [] });
    h.admin = fake.client;
    h.computeAlternatives.mockImplementation(async () => {
      throw new Error("quota");
    });
    const leg = await getLeg(santos, guaxupe);
    expect(leg.isEstimate).toBe(true);
    expect(leg.roadNames).toEqual([]);
    // ~300 km straight line, x1.35
    expect(leg.distanceM).toBeGreaterThan(380_000);
    expect(leg.distanceM).toBeLessThan(440_000);
    expect(leg.durationS).toBeCloseTo((leg.distanceM / 1000 / 70) * 3600, -1);
    expect(fake.calls.some((c) => c.op === "upsert" || c.op === "insert")).toBe(false);
  });

  it("uses the cache without calling Google", async () => {
    const fake = fakeAdmin({
      route_leg_cache: [
        { from_key: legCacheKey(santos), to_key: legCacheKey(guaxupe), distance_m: 440_000, duration_s: 19_800,
          road_names: ["Anhanguera"], polyline: "abc", highway_share: 0.9 },
      ],
    });
    h.admin = fake.client;
    const leg = await getLeg(santos, guaxupe);
    expect(h.computeAlternatives).not.toHaveBeenCalled();
    expect(leg).toEqual({ distanceM: 440_000, durationS: 19_800, roadNames: ["Anhanguera"], polyline: "abc", isEstimate: false });
  });

  it("picks the best alternative and caches it", async () => {
    const fake = fakeAdmin({ route_leg_cache: [] });
    h.admin = fake.client;
    h.computeAlternatives.mockResolvedValue([
      { distanceM: 70_000, durationS: 4200, polyline: "paved", steps: [{ distanceM: 70_000, instruction: "Rod. Fernão Dias/BR-381" }] },
    ]);
    const leg = await getLeg(santos, guaxupe);
    expect(leg).toMatchObject({ polyline: "paved", roadNames: ["Fernão Dias"], isEstimate: false });
    expect(fake.tables.route_leg_cache).toHaveLength(1);
  });

  it("caches walks apart from drives", async () => {
    const fake = fakeAdmin({
      route_leg_cache: [
        { from_key: legCacheKey(santos), to_key: legCacheKey(guaxupe), distance_m: 440_000, duration_s: 19_800, road_names: [], polyline: "drive", highway_share: 0.9 },
      ],
    });
    h.admin = fake.client;
    h.computeAlternatives.mockResolvedValue([{ distanceM: 600, durationS: 480, polyline: "walk", steps: [] }]);
    const walk = await getLeg(santos, guaxupe, "walk");
    expect(h.computeAlternatives).toHaveBeenCalledWith(santos, guaxupe, "WALK");
    expect(walk).toMatchObject({ polyline: "walk", distanceM: 600 });
    expect(fake.tables.route_leg_cache).toHaveLength(2);
    expect(fake.tables.route_leg_cache[1]).toMatchObject({ from_key: `walk:${legCacheKey(santos)}`, to_key: legCacheKey(guaxupe) });
    // the drive still reads its own row, and a second walk reads the cached one
    h.computeAlternatives.mockClear();
    expect((await getLeg(santos, guaxupe)).polyline).toBe("drive");
    expect((await getLeg(santos, guaxupe, "walk")).polyline).toBe("walk");
    expect(h.computeAlternatives).not.toHaveBeenCalled();
  });

  it("estimates a walk at 4.8 km/h over a straight line x1.3", async () => {
    h.admin = fakeAdmin({ route_leg_cache: [] }).client;
    h.computeAlternatives.mockRejectedValue(new Error("quota"));
    const leg = await getLeg({ lat: 47.37, lng: 8.54 }, { lat: 47.38, lng: 8.54 }, "walk");
    expect(leg.isEstimate).toBe(true);
    expect(leg.durationS).toBeCloseTo((leg.distanceM / 1000 / 4.8) * 3600, -1);
    expect(leg.distanceM).toBeGreaterThan(1300);
    expect(leg.distanceM).toBeLessThan(1500);
  });
});
