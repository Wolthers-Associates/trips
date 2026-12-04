import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown, replanDay: vi.fn(async () => {}) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("./replan", () => ({ replanDay: h.replanDay }));

import { replanFor, replanGroup } from "./replan-scope";

const days = (calls: unknown[][]) => calls.map((c) => c[2]);

describe("replanFor", () => {
  beforeEach(() => {
    h.replanDay.mockClear();
    h.admin = fakeAdmin({ trips: [{ id: "t", start_date: "2026-12-13", end_date: "2026-12-18" }] }).client;
  });

  it("rebuilds every day for a start", async () => {
    await replanFor("t", "g", ["start"], ["2026-12-15"]);
    expect(days(h.replanDay.mock.calls)).toEqual(["2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
  });

  it("rebuilds the day and the next for a stop", async () => {
    await replanFor("t", "g", ["stop"], ["2026-12-15"]);
    expect(days(h.replanDay.mock.calls)).toEqual(["2026-12-15", "2026-12-16"]);
  });

  it("rebuilds only the last day for a visit on it", async () => {
    await replanFor("t", "g", ["visit"], ["2026-12-18"]);
    expect(days(h.replanDay.mock.calls)).toEqual(["2026-12-18"]);
  });

  it("rebuilds nothing, and returns, for a trip with no end date", async () => {
    h.admin = fakeAdmin({ trips: [{ id: "t", start_date: "2026-12-13", end_date: null }] }).client;
    await replanGroup("t", "g");
    expect(h.replanDay).not.toHaveBeenCalled();
  });

  it("replanGroup rebuilds every day", async () => {
    await replanGroup("t", "g");
    expect(h.replanDay).toHaveBeenCalledTimes(6);
  });
});
