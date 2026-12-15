// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({
  admin: null as unknown,
  viewer: null as unknown,
  access: null as unknown,
  key: vi.fn(),
  points: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: async () => h.viewer }));
vi.mock("@/lib/auth/client-access", () => ({
  normaliseEmail: (e: string) => e.trim().toLowerCase(),
  clientAccess: async () => h.access,
}));
vi.mock("@/lib/notes/live-key", () => ({ liveKey: h.key }));
vi.mock("@/lib/notes/live-points", () => ({ livePoints: h.points }));

import { POST as KEY } from "./route";
import { POST as POINTS } from "./points/route";

const STAFF = { kind: "staff", profileId: "u1", name: "Daniel", email: "d@wolthers.com" };
const TRIP = "5b0c7e1e-2a7c-4c1e-9f1a-1c2d3e4f5a6b";
const LINE = { speaker: "1", lang: "pt", text: "Choveu pouco.", translation: "It rained little." };
const send = (route: typeof KEY, body: unknown) =>
  route(new NextRequest("https://trips.wolthers.com/api/visit-notes/live", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }));

let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  errors = vi.spyOn(console, "error").mockImplementation(() => {});
  errors.mockClear();
  h.viewer = STAFF;
  h.access = null;
  h.key.mockReset().mockResolvedValue({ status: "ok", key: "snx_temp_1" });
  h.points.mockReset().mockResolvedValue({ status: "done", points: [{ section: "Crop", text: "It rained little." }] });
  h.admin = fakeAdmin({
    trips: [{ id: TRIP }],
    trip_plan_items: [
      { id: "i1", trip_id: "t1", kind: "visit", company_id: "c1" },
      { id: "i2", trip_id: "t1", kind: "visit", company_id: null },
      { id: "i9", trip_id: "t9", kind: "visit", company_id: "c1" },
    ],
  }).client;
});

// Both routes let in the same people.
describe.each([
  ["the key", KEY, {}, () => h.key],
  ["the suggestions", POINTS, { lines: [LINE] }, () => h.points],
])("who gets %s", (_name, route, extra, work) => {
  const at = (itemId: unknown) => send(route, { itemId, ...extra });

  it("staff do, on a visit and for a trip's meeting notes", async () => {
    expect((await at("i1")).status).toBe(200);
    expect((await at(`meeting:${TRIP}:2027-07-07`)).status).toBe(200);
  });

  it("someone not signed in doesn't", async () => {
    h.viewer = { kind: "public" };
    expect((await at("i1")).status).toBe(401);
    expect(work()).not.toHaveBeenCalled();
  });

  it("a client does on their trip's visits, not on another trip's, and never for meeting notes", async () => {
    h.viewer = { kind: "client", userId: "x", email: "guest@x.com" };
    h.access = { name: "Guest", tripIds: ["t1", TRIP], companyIds: [] };
    expect((await at("i1")).status).toBe(200);
    expect((await at("i9")).status).toBe(404);
    expect((await at(`meeting:${TRIP}:2027-07-07`)).status).toBe(403);
    expect(work()).toHaveBeenCalledTimes(1);
  });

  it("nobody does for a visit that isn't there, one with no company, or no visit at all", async () => {
    expect((await at("nope")).status).toBe(404);
    expect((await at("i2")).status).toBe(403);
    expect((await at(undefined)).status).toBe(400);
    expect((await send(route, "not json")).status).toBe(400);
    expect(work()).not.toHaveBeenCalled();
  });
});

describe("POST /api/visit-notes/live", () => {
  it("gives the key, and nothing may keep it", async () => {
    const res = await send(KEY, { itemId: "i1" });
    expect(await res.json()).toEqual({ key: "snx_temp_1" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(errors).not.toHaveBeenCalled();
  });

  it("says why there is none", async () => {
    for (const [status, code] of [["unset", "unset"], ["credit", "credit"]]) {
      h.key.mockResolvedValue({ status });
      const res = await send(KEY, { itemId: "i1" });
      expect(res.status).toBe(503);
      expect((await res.json()).code).toBe(code);
    }
    h.key.mockResolvedValue({ status: "failed" });
    expect((await send(KEY, { itemId: "i1" })).status).toBe(502);
  });

  it("logs why the last stream ended, on one line", async () => {
    await send(KEY, { itemId: "i1", after: "400 invalid_request:\nBad audio" });
    expect(errors.mock.calls[0].join(" ")).toContain('"400 invalid_request:\\nBad audio"');
  });
});

describe("POST /api/visit-notes/live/points", () => {
  it("passes on the lines, the sections and what was suggested, cleaned", async () => {
    const res = await send(POINTS, {
      itemId: "i1",
      sections: ["Crop", 3, ""],
      before: [{ text: "Bom dia." }],
      lines: [LINE, { text: "" }, null, { text: "Yes.", lang: "en", speaker: 2 }],
      suggested: ["Old"],
    });
    expect(await res.json()).toEqual({ points: [{ section: "Crop", text: "It rained little." }] });
    expect(h.points).toHaveBeenCalledWith({
      sections: ["Crop"],
      before: [{ speaker: null, lang: "und", text: "Bom dia.", translation: null }],
      lines: [LINE, { speaker: null, lang: "en", text: "Yes.", translation: null }],
      suggested: ["Old"],
    });
  });

  it("is 400 when nothing was said, 502 when there is no answer", async () => {
    expect((await send(POINTS, { itemId: "i1", lines: [] })).status).toBe(400);
    expect((await send(POINTS, { itemId: "i1", lines: "x" })).status).toBe(400);
    h.points.mockResolvedValue({ status: "failed" });
    expect((await send(POINTS, { itemId: "i1", lines: [LINE] })).status).toBe(502);
  });
});
