import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({
  admin: null as unknown,
  viewer: null as unknown,
  transcribe: vi.fn(),
  download: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));
vi.mock("@/lib/auth/viewer", () => ({ getViewer: async () => h.viewer }));
vi.mock("@/lib/auth/client-access", () => ({
  normaliseEmail: (e: string) => e.trim().toLowerCase(),
  clientAccess: async () => ({ name: "Cli", tripIds: ["t1"], companyIds: [] }),
}));
vi.mock("@/lib/notes/transcribe", () => ({ transcribePhoto: h.transcribe }));
vi.mock("@/lib/notes/photos", () => ({ downloadPhoto: h.download }));

import { POST } from "./route";

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1]);
const call = (id = "p1") => POST(new NextRequest(`https://trips.wolthers.com/api/visit-notes/photos/${id}/read`, { method: "POST" }), { params: Promise.resolve({ id }) });

let tables: Record<string, Record<string, unknown>[]>;
function seed(failures: Record<string, string> = {}) {
  tables = {
    company_visit_notes: [{ id: "n1", trip_id: "t1", company_id: "c1", author_profile_id: "u1", author_email: "c@x.com" }],
    company_visit_note_photos: [{ id: "p1", note_id: "n1", storage_path: "t1/n1/p1.jpg", transcript: null, transcript_status: "pending" }],
  };
  h.admin = fakeAdmin(tables, {}, failures).client;
}

describe("POST /api/visit-notes/photos/[id]/read", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.viewer = { kind: "client", userId: "x", email: "c@x.com" };
    h.transcribe.mockReset();
    h.download.mockReset();
    h.download.mockResolvedValue(JPEG);
    seed();
  });

  it("is 401 for the public", async () => {
    h.viewer = { kind: "public" };
    expect((await call()).status).toBe(401);
  });

  it("is 404 for an unknown photo", async () => {
    expect((await call("nope")).status).toBe(404);
  });

  it("is 403 for a client who is not the author", async () => {
    h.viewer = { kind: "client", userId: "x", email: "other@x.com" };
    expect((await call()).status).toBe(403);
    expect(h.transcribe).not.toHaveBeenCalled();
  });

  it("lets staff read a photo they did not take", async () => {
    h.viewer = { kind: "staff", profileId: "u2", name: "S", email: "s@w.com" };
    // staff may read anything
    h.transcribe.mockResolvedValue({ status: "empty" });
    expect((await call()).status).toBe(200);
  });

  it("is 403 for a client who lost the trip", async () => {
    tables.company_visit_notes[0].trip_id = "t9";
    expect((await call()).status).toBe(403);
  });

  it("saves done text for the author", async () => {
    h.transcribe.mockResolvedValue({ status: "done", text: "Arábica 52" });
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "done", transcript: "Arábica 52" });
    expect(tables.company_visit_note_photos[0]).toMatchObject({ transcript: "Arábica 52", transcript_status: "done" });
  });

  it("saves empty with no transcript", async () => {
    h.transcribe.mockResolvedValue({ status: "empty" });
    expect(await (await call()).json()).toEqual({ status: "empty", transcript: null });
    expect(tables.company_visit_note_photos[0]).toMatchObject({ transcript: null, transcript_status: "empty" });
  });

  it("saves failed when Storage download fails", async () => {
    h.download.mockRejectedValue(new Error("gone"));
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "failed", transcript: null });
    expect(tables.company_visit_note_photos[0]).toMatchObject({ transcript: null, transcript_status: "failed" });
    expect(h.transcribe).not.toHaveBeenCalled();
  });

  it("saves failed without calling Claude when the bytes are not a JPEG", async () => {
    h.download.mockResolvedValue(new Uint8Array([0x89, 0x50, 0x4e, 0x47]));
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "failed", transcript: null });
    expect(tables.company_visit_note_photos[0]).toMatchObject({ transcript: null, transcript_status: "failed" });
    expect(h.transcribe).not.toHaveBeenCalled();
  });

  it("is 500 when the result cannot be saved", async () => {
    seed({ "company_visit_note_photos:update": "boom" });
    h.transcribe.mockResolvedValue({ status: "done", text: "x" });
    expect((await call()).status).toBe(500);
  });
});
