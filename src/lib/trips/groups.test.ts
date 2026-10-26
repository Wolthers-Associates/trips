import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { ensureGroupId } from "./groups";

describe("ensureGroupId", () => {
  it("returns the trip's first group", async () => {
    h.admin = fakeAdmin({ trip_groups: [{ id: "g1", trip_id: "t1", name: "Main", sort: 0 }] }).client;
    expect(await ensureGroupId("t1")).toBe("g1");
  });

  it("creates the default group for a trip made by the old app after the migration", async () => {
    const fake = fakeAdmin({ trip_groups: [] });
    h.admin = fake.client;
    const id = await ensureGroupId("t9");
    expect(fake.tables.trip_groups).toEqual([expect.objectContaining({ id, trip_id: "t9", name: "Main" })]);
  });
});
