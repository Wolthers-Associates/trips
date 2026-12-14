import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/client-access", () => ({
  clientAccess: vi.fn(),
  normaliseEmail: (e: string) => e.trim().toLowerCase(),
}));

import { clientAccess } from "@/lib/auth/client-access";
import {
  canDeleteNote,
  canEditNote,
  canReadNote,
  canWriteMeetings,
  canWriteOnTrip,
  readerFor,
  type NoteReader,
} from "./access";

beforeEach(() => {
  vi.resetAllMocks();
});

const staff: NoteReader = { kind: "staff", profileId: "p1", name: "Daniel" };
const client = (o: Partial<Extract<NoteReader, { kind: "client" }>> = {}): NoteReader => ({
  kind: "client", email: "ola@buyer.com", name: "Ola", tripIds: ["t1"], companyIds: ["buyer"], ...o,
});
const note = (o: Partial<{ trip_id: string | null; company_id: string; share_with_host: boolean; author_email: string | null; author_profile_id: string | null }> = {}) => ({
  trip_id: "t1", company_id: "host", share_with_host: false, author_email: null, author_profile_id: "p9", ...o,
});

describe("canReadNote", () => {
  it("staff read everything", () => {
    expect(canReadNote(staff, note())).toBe(true);
    expect(canReadNote(staff, note({ trip_id: null }))).toBe(true);
  });

  it("a client on the trip reads an unshared staff note and another client's note", () => {
    expect(canReadNote(client(), note())).toBe(true);
    expect(canReadNote(client(), note({ author_profile_id: null, author_email: "x@other.com" }))).toBe(true);
  });

  it("a client from the visited company reads only shared notes and their own", () => {
    const host = client({ companyIds: ["host"] });
    expect(canReadNote(host, note())).toBe(false);
    expect(canReadNote(host, note({ share_with_host: true }))).toBe(true);
    expect(canReadNote(host, note({ author_profile_id: null, author_email: " Ola@Buyer.com " }))).toBe(true);
  });

  it("a host-company client cannot read a shared note with no trip, or on a trip they are not on", () => {
    const host = client({ companyIds: ["host"] });
    expect(canReadNote(host, note({ share_with_host: true, trip_id: null }))).toBe(false);
    expect(canReadNote(host, note({ share_with_host: true, trip_id: "t2" }))).toBe(false);
  });

  it("a client cannot read a note with no trip, nor one on a trip they can't see", () => {
    expect(canReadNote(client(), note({ trip_id: null }))).toBe(false);
    expect(canReadNote(client(), note({ trip_id: "t2" }))).toBe(false);
  });
});

describe("canWriteOnTrip", () => {
  it("staff anywhere; clients on their trips only", () => {
    expect(canWriteOnTrip(staff, "t9")).toBe(true);
    expect(canWriteOnTrip(client(), "t1")).toBe(true);
    expect(canWriteOnTrip(client(), "t2")).toBe(false);
  });
});

describe("canEditNote", () => {
  it("staff cannot edit a client's note, but can edit their own", () => {
    expect(canEditNote(staff, note({ author_profile_id: null, author_email: "ola@buyer.com" }))).toBe(false);
    expect(canEditNote(staff, note({ author_profile_id: "p1" }))).toBe(true);
  });

  it("a client edits their own note, matched by normalised email", () => {
    expect(canEditNote(client(), note({ author_profile_id: null, author_email: "OLA@buyer.com " }))).toBe(true);
    expect(canEditNote(client(), note({ author_profile_id: null, author_email: "x@y.com" }))).toBe(false);
  });

  it("a client who lost the trip cannot edit", () => {
    expect(canEditNote(client({ tripIds: [] }), note({ author_profile_id: null, author_email: "ola@buyer.com" }))).toBe(false);
    expect(canEditNote(client(), note({ trip_id: null, author_profile_id: null, author_email: "ola@buyer.com" }))).toBe(false);
  });
});

describe("canDeleteNote", () => {
  it("staff delete any note; a client only their own", () => {
    expect(canDeleteNote(staff, note({ author_profile_id: null, author_email: "x@y.com" }))).toBe(true);
    expect(canDeleteNote(client(), note())).toBe(false);
    expect(canDeleteNote(client(), note({ author_profile_id: null, author_email: "ola@buyer.com" }))).toBe(true);
  });
});

describe("readerFor", () => {
  it("is null for the public and for a client with no access", async () => {
    vi.mocked(clientAccess).mockResolvedValue(null);
    expect(await readerFor({ kind: "public" })).toBeNull();
    expect(await readerFor({ kind: "client", userId: "u", email: "a@b.com" })).toBeNull();
  });

  it("builds a staff and a client reader", async () => {
    expect(await readerFor({ kind: "staff", profileId: "p1", name: "D", email: "d@w.com" })).toEqual({ kind: "staff", profileId: "p1", name: "D" });
    vi.mocked(clientAccess).mockResolvedValue({ tripIds: ["t1"], companyIds: ["c"], name: "Ola" });
    expect(await readerFor({ kind: "client", userId: "u", email: "A@b.com" })).toEqual({
      kind: "client", email: "a@b.com", name: "Ola", tripIds: ["t1"], companyIds: ["c"],
    });
  });
});

describe("canReadNote: meeting notes and who they are for", () => {
  const meeting = (o: Record<string, unknown> = {}) => ({ ...note({ company_id: "buyer" }), kind: "meeting", audience: "staff", ...o });

  it("staff read every meeting note", () => {
    expect(canReadNote(staff, meeting())).toBe(true);
    expect(canReadNote(staff, meeting({ audience: "trip" }))).toBe(true);
  });

  it("a client on the trip reads one open to the trip, even with their own company on it", () => {
    expect(canReadNote(client(), meeting({ audience: "trip" }))).toBe(true);
    expect(canReadNote(client(), meeting({ audience: "trip", company_id: null }))).toBe(true);
  });

  it("Wolthers only is never a client's, nor is a meeting note on another trip", () => {
    expect(canReadNote(client(), meeting())).toBe(false);
    expect(canReadNote(client(), meeting({ audience: "something new" }))).toBe(false);
    expect(canReadNote(client({ tripIds: ["t2"] }), meeting({ audience: "trip" }))).toBe(false);
  });

  it("a visit note made Wolthers only is hidden from clients too; one from before the column reads as before", () => {
    expect(canReadNote(client(), { ...note(), audience: "staff" })).toBe(false);
    expect(canReadNote(client(), note())).toBe(true);
  });
});

describe("canWriteMeetings", () => {
  it("staff only", () => {
    expect(canWriteMeetings(staff)).toBe(true);
    expect(canWriteMeetings(client())).toBe(false);
  });
});
