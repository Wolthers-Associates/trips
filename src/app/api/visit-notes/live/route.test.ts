// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({
  admin: null as unknown,
  viewer: null as unknown,
  access: null as unknown,
  live: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: async () => h.viewer }));
vi.mock("@/lib/auth/client-access", () => ({
  normaliseEmail: (e: string) => e.trim().toLowerCase(),
  clientAccess: async () => h.access,
}));
vi.mock("@/lib/notes/live-transcribe", () => ({ transcribeLive: h.live }));

import { POST } from "./route";

const STAFF = { kind: "staff", profileId: "u1", name: "Daniel", email: "d@wolthers.com" };
const REPLY = { lines: [{ lang: "pt", text: "Oi", english: "Hi" }], points: [] };

function form(over: Record<string, string | Blob | null> = {}) {
  const f = new FormData();
  const fields: Record<string, string | Blob | null> = {
    itemId: "i1",
    audio: new Blob([new Uint8Array([1, 2, 3])], { type: "audio/mp4" }),
    sections: JSON.stringify(["Crop and volumes", "Quality"]),
    before: JSON.stringify(["a", "b", "c", "d"]),
    suggested: JSON.stringify(["p"]),
    ...over,
  };
  for (const [k, v] of Object.entries(fields)) if (v !== null) f.append(k, v);
  return f;
}
const call = (f: FormData = form()) => POST(new NextRequest("https://trips.wolthers.com/api/visit-notes/live", { method: "POST", body: f }));

describe("POST /api/visit-notes/live", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.viewer = STAFF;
    h.access = null;
    h.live.mockReset();
    h.live.mockResolvedValue({ status: "done", reply: REPLY });
    h.admin = fakeAdmin({
      trip_plan_items: [
        { id: "i1", trip_id: "t1", kind: "visit", company_id: "c1" },
        { id: "i2", trip_id: "t1", kind: "visit", company_id: null },
        { id: "i9", trip_id: "t9", kind: "visit", company_id: "c1" },
      ],
    }).client;
  });

  it("types up the slice for staff, with the sections, the last three lines and what was suggested", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(REPLY);
    const [bytes, mime, context] = h.live.mock.calls[0];
    expect(Array.from(bytes as Uint8Array)).toEqual([1, 2, 3]);
    expect(mime).toBe("audio/mp4");
    expect(context).toEqual({ sections: ["Crop and volumes", "Quality"], before: ["b", "c", "d"], suggested: ["p"] });
  });

  it("is 401 for someone not signed in, and never calls Gemini", async () => {
    h.viewer = { kind: "public" };
    expect((await call()).status).toBe(401);
    expect(h.live).not.toHaveBeenCalled();
  });

  it("works for a client on the trip, and is 404 for one on another trip", async () => {
    h.viewer = { kind: "client", userId: "x", email: "guest@x.com" };
    h.access = { name: "Guest", tripIds: ["t1"], companyIds: [] };
    expect((await call()).status).toBe(200);
    expect((await call(form({ itemId: "i9" }))).status).toBe(404);
    expect(h.live).toHaveBeenCalledTimes(1);
  });

  it("is 404 for a visit that doesn't exist, 403 for one with no company", async () => {
    expect((await call(form({ itemId: "nope" }))).status).toBe(404);
    expect((await call(form({ itemId: "i2" }))).status).toBe(403);
    expect(h.live).not.toHaveBeenCalled();
  });

  it("is 400 without a visit or audio, 413 for a slice over 2 MB, 415 for audio it can't read", async () => {
    expect((await call(form({ itemId: null }))).status).toBe(400);
    expect((await call(form({ audio: null }))).status).toBe(400);
    expect((await call(form({ audio: new Blob([], { type: "audio/mp4" }) }))).status).toBe(400);
    expect((await call(form({ audio: new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: "audio/mp4" }) }))).status).toBe(413);
    expect((await call(form({ audio: new Blob([new Uint8Array([1])], { type: "video/quicktime" }) }))).status).toBe(415);
    expect(h.live).not.toHaveBeenCalled();
  });

  it("is 502 when the slice couldn't be typed up", async () => {
    h.live.mockResolvedValue({ status: "failed" });
    const res = await call();
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: "Couldn't type up this part" });
  });

  it("reads bad lists as empty", async () => {
    await call(form({ sections: "{", before: "3", suggested: JSON.stringify({}) }));
    expect(h.live.mock.calls[0][2]).toEqual({ sections: [], before: [], suggested: [] });
  });

  it("types up a slice of a meeting note for staff; a client is refused, even on the trip, and a gone trip is 404", async () => {
    const TRIP = "5b0c7e1e-2a7c-4c1e-9f1a-1c2d3e4f5a6b";
    h.admin = fakeAdmin({ trips: [{ id: TRIP }] }).client;
    const anchor = `meeting:${TRIP}:2027-07-07`;
    expect((await call(form({ itemId: anchor }))).status).toBe(200);
    expect((await call(form({ itemId: `meeting:${"6b0c7e1e-2a7c-4c1e-9f1a-1c2d3e4f5a6b"}:2027-07-07` }))).status).toBe(404);
    h.viewer = { kind: "client", userId: "x", email: "ola@buyer.com" };
    h.access = { tripIds: [TRIP], companyIds: [], name: "Ola" };
    expect((await call(form({ itemId: anchor }))).status).toBe(403);
    h.access = { tripIds: ["t9"], companyIds: [], name: "Ola" };
    expect((await call(form({ itemId: anchor }))).status).toBe(404);
  });
});

