import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { estimateSourceFor } from "./source";

const office = (id: string, name: string, city: string) => ({ id, name, fantasy_name: null, city, state: "MG", country: "Brazil", address: null, latitude: null, longitude: null });

/** Cooxupé has offices in Guaxupé (g), Santos (s) and Alfenas (a); Carpec Cooxupé (c) is another company. */
function seed(sources: Record<string, unknown>[], failures: Record<string, string> = {}) {
  const fake = fakeAdmin(
    {
      companies: [
        { id: "g", name: "Cooxupé", fantasy_name: null, city: "Guaxupé", person_type: "J" },
        { id: "s", name: "Cooxupé Santos", fantasy_name: null, city: "Santos", person_type: "J" },
        { id: "a", name: "Cooxupé-Alfenas", fantasy_name: null, city: "Alfenas", person_type: "J" },
        { id: "c", name: "Carpec Cooxupé", fantasy_name: null, city: "Carmo", person_type: "J" },
      ],
      bi_estimate_sources: sources,
    },
    { trip_search_companies: [office("a", "Cooxupé-Alfenas", "Alfenas"), office("g", "Cooxupé", "Guaxupé"), office("s", "Cooxupé Santos", "Santos"), office("c", "Carpec Cooxupé", "Carmo")] },
    failures,
  );
  h.admin = fake.client;
  return fake;
}

describe("estimateSourceFor", () => {
  it("finds the source whose company is the visited office", async () => {
    seed([
      { id: "src-g", name: "Cooxupé", kind: "company", company_id: "g" },
      { id: "src-s", name: "Cooxupé Santos", kind: "company", company_id: "s" },
    ]);
    expect(await estimateSourceFor("s")).toEqual({ id: "src-s", name: "Cooxupé Santos" });
  });

  it("else finds the one linked to another office of the same company (Cooxupé Santos finds Cooxupé's)", async () => {
    const fake = seed([
      { id: "src-g", name: "Cooxupé", kind: "company", company_id: "g" },
      { id: "src-c", name: "Carpec", kind: "company", company_id: "c" },
      { id: "src-conab", name: "Conab", kind: "public_body", company_id: null },
    ]);
    expect(await estimateSourceFor("s")).toEqual({ id: "src-g", name: "Cooxupé" });
    const read = fake.calls.find((c) => c.table === "bi_estimate_sources");
    expect(read?.filters).toEqual(["company_id in"]);
    // The visited office first, then its same-company offices; never Carpec Cooxupé.
    expect(read?.ins?.company_id).toEqual(["s", "a", "g"]);
  });

  it("takes the first same-company office's source, in office order, when several have one", async () => {
    seed([
      { id: "src-g", name: "Cooxupé", kind: "company", company_id: "g" },
      { id: "src-a", name: "Cooxupé Alfenas", kind: "company", company_id: "a" },
    ]);
    expect(await estimateSourceFor("s")).toEqual({ id: "src-a", name: "Cooxupé Alfenas" });
  });

  it("else returns null, and never creates a source", async () => {
    const fake = seed([{ id: "src-c", name: "Carpec", kind: "company", company_id: "c" }]);
    expect(await estimateSourceFor("s")).toBeNull();
    expect(fake.calls.filter((c) => c.op !== "select")).toEqual([]);
  });

  it("returns null without reading sources when the company isn't in sys", async () => {
    const fake = seed([]);
    expect(await estimateSourceFor("nope")).toBeNull();
    expect(fake.calls.some((c) => c.table === "bi_estimate_sources")).toBe(false);
  });

  it("throws when the sources can't be read", async () => {
    seed([], { "bi_estimate_sources:select": "boom" });
    await expect(estimateSourceFor("s")).rejects.toThrow("boom");
  });
});
