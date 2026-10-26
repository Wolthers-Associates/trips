import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { makeTripKey, nextFreeKey, resolveTripKey } from "./keys";

describe("makeTripKey", () => {
  it("builds client prefix, month and year", () => {
    expect(makeTripKey("Joh Joh Kaffe", "2027-07-06")).toBe("JOH-JUL27");
    expect(makeTripKey("Ölfabrik", "2026-11-02")).toBe("OLF-NOV26");
    expect(makeTripKey("Q", "2026-01-10")).toBe("QXX-JAN26");
  });
});

describe("nextFreeKey", () => {
  it("appends a counter when the base is taken", async () => {
    expect(await nextFreeKey("JOH-JUL27", async (k) => k === "JOH-JUL27")).toBe("JOH-JUL27-2");
    expect(await nextFreeKey("JOH-JUL27", async () => false)).toBe("JOH-JUL27");
  });
});

describe("resolveTripKey", () => {
  it("matches access codes case-insensitively and falls back to aliases", async () => {
    h.admin = fakeAdmin({
      trips: [{ id: "t1", access_code: "SCTA-2025" }, { id: "t2", access_code: "CPH_NESP_BT_0825" }],
      trip_key_aliases: [{ key: "OLD-KEY", trip_id: "t1" }],
    }).client;
    expect(await resolveTripKey("scta-2025")).toEqual({ tripId: "t1", canonicalKey: "SCTA-2025", isAlias: false });
    expect(await resolveTripKey("CPH_NESP_BT_0825")).toEqual({ tripId: "t2", canonicalKey: "CPH_NESP_BT_0825", isAlias: false });
    expect(await resolveTripKey("CPHXNESP_BT_0825")).toBeNull();
    expect(await resolveTripKey("old-key")).toEqual({ tripId: "t1", canonicalKey: "SCTA-2025", isAlias: true });
    expect(await resolveTripKey("NOPE")).toBeNull();
  });

  it("never treats wildcards or odd characters as a match", async () => {
    const fake = fakeAdmin({ trips: [{ id: "t1", access_code: "SCTA-2025" }], trip_key_aliases: [] });
    h.admin = fake.client;
    for (const key of ["*", "S*", "*-2025", "%", "SCTA%", "a b", "x".repeat(41), ""]) {
      expect(await resolveTripKey(key)).toBeNull();
    }
    expect(fake.calls).toEqual([]);
  });
});
