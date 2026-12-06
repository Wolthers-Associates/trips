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
vi.mock("@/lib/notes/transcribe-audio", () => ({ transcribeAudio: h.transcribe }));
vi.mock("@/lib/notes/recordings", () => ({ downloadAudio: h.download }));

import { POST } from "./route";

const call = (id = "r1") =>
  POST(new NextRequest(`https://trips.wolthers.com/api/visit-notes/recordings/${id}/transcribe`, { method: "POST" }), { params: Promise.resolve({ id }) });

let tables: Record<string, Record<string, unknown>[]>;
function seed(failures: Record<string, string> = {}) {
  tables = {
    company_visit_notes: [{ id: "n1", trip_id: "t1", company_id: "c1", author_profile_id: "u1", author_email: "c@x.com" }],
    company_visit_note_recordings: [
      { id: "r1", note_id: "n1", storage_path: "n1/r1.m4a", mime_type: "audio/mp4", transcript: null, transcript_status: "pending" },
    ],
  };
  h.admin = fakeAdmin(tables, {}, failures).client;
}

describe("POST /api/visit-notes/recordings/[id]/transcribe", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.viewer = { kind: "client", userId: "x", email: "c@x.com" };
    h.transcribe.mockReset();
    h.download.mockReset();
    h.download.mockResolvedValue(new Uint8Array([1, 2, 3]));
    seed();
  });

  it("is 401 for the public", async () => {
    h.viewer = { kind: "public" };
    expect((await call()).status).toBe(401);
  });

  it("is 404 for an unknown part", async () => {
    expect((await call("nope")).status).toBe(404);
  });

  it("is 403 for a client who is not the author", async () => {
    h.viewer = { kind: "client", userId: "x", email: "other@x.com" };
    expect((await call()).status).toBe(403);
    expect(h.transcribe).not.toHaveBeenCalled();
  });

  it("lets staff type up anyone's part", async () => {
    h.viewer = { kind: "staff", profileId: "u2", name: "S", email: "s@w.com" };
    h.transcribe.mockResolvedValue({ status: "empty" });
    expect((await call()).status).toBe(200);
  });

  it("types up a part and saves the text", async () => {
    h.transcribe.mockResolvedValue({ status: "done", text: "Speaker 1: oi" });
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "done", transcript: "Speaker 1: oi" });
    expect(h.transcribe).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]), "audio/mp4");
    expect(tables.company_visit_note_recordings[0]).toMatchObject({ transcript: "Speaker 1: oi", transcript_status: "done" });
  });

  it("a part over 14 MB fails without calling Gemini", async () => {
    h.download.mockResolvedValue(new Uint8Array(14 * 1024 * 1024 + 1));
    expect(await (await call()).json()).toEqual({ status: "failed", transcript: null });
    expect(h.transcribe).not.toHaveBeenCalled();
    expect(tables.company_visit_note_recordings[0]).toMatchObject({ transcript: null, transcript_status: "failed" });
  });

  it("a download failure saves failed, and the log says reading the part from Storage is what failed", async () => {
    h.download.mockRejectedValue(new Error("gone"));
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "failed", transcript: null });
    expect(tables.company_visit_note_recordings[0]).toMatchObject({ transcript_status: "failed" });
    expect(h.transcribe).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith("Recording transcript: couldn't read the part from Storage", "r1", "gone");
  });

  it("marks the part pending, with when its typing-up started, before typing it up (Try again too)", async () => {
    tables.company_visit_note_recordings[0].transcript_status = "failed";
    let during: Record<string, unknown> = {};
    h.transcribe.mockImplementation(async () => {
      during = { ...tables.company_visit_note_recordings[0] };
      return { status: "done", text: "Speaker 1: oi" };
    });
    const before = Date.now();
    await call();
    expect(during.transcript_status).toBe("pending");
    const started = Date.parse(String(during.transcribe_started_at));
    expect(started).toBeGreaterThanOrEqual(before);
    expect(started).toBeLessThanOrEqual(Date.now());
    expect(tables.company_visit_note_recordings[0]).toMatchObject({ transcript_status: "done", transcribe_started_at: during.transcribe_started_at });
  });

  it("still types the part up when its start can't be marked", async () => {
    const fake = fakeAdmin(tables);
    let updates = 0;
    const from = fake.client.from;
    fake.client.from = (table: string) => {
      const b = from(table);
      if (table === "company_visit_note_recordings") {
        const update = b.update;
        b.update = (p: unknown) => (++updates === 1 ? fakeAdmin({}, {}, { "x:update": "column missing" }).client.from("x").update(p) : update(p));
      }
      return b;
    };
    h.admin = fake.client;
    h.transcribe.mockResolvedValue({ status: "done", text: "Speaker 1: oi" });
    const res = await call();
    expect(res.status).toBe(200);
    expect(tables.company_visit_note_recordings[0]).toMatchObject({ transcript: "Speaker 1: oi", transcript_status: "done" });
  });

  it("is 500 when the result cannot be saved", async () => {
    seed({ "company_visit_note_recordings:update": "boom" });
    h.transcribe.mockResolvedValue({ status: "done", text: "x" });
    const res = await call();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Could not type up the recording" });
  });
});
