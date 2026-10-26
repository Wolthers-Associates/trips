import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { addComment, listComments, validateComment } from "./comments";

describe("validateComment", () => {
  it("accepts a name and a message", () => {
    expect(validateComment({ name: "Roger", body: "Great plan" })).toEqual({ ok: true });
  });

  it.each([
    [{ name: "", body: "x" }],
    [{ name: "x".repeat(81), body: "x" }],
    [{ name: "Roger", body: "x".repeat(2001) }],
    [{ name: "Roger", body: "x", rating: 6 }],
    [{ name: "Roger", body: "x", website: "spam.example" }],
  ])("rejects %j", (input) => {
    expect(validateComment(input).ok).toBe(false);
  });
});

describe("addComment", () => {
  it("posts as the signed-in staff member", async () => {
    const fake = fakeAdmin({ trip_comments: [] });
    h.admin = fake.client;
    await addComment("t1", { name: "Someone else", body: " Looks good " }, { kind: "staff", profileId: "u1", name: "Daniel Wolthers", email: "d@w.com" });
    expect(fake.tables.trip_comments[0]).toMatchObject({ trip_id: "t1", author_name: "Daniel Wolthers", author_profile_id: "u1", body: "Looks good" });
  });

  it("refuses invalid input", async () => {
    h.admin = fakeAdmin({ trip_comments: [] }).client;
    await expect(addComment("t1", { name: "", body: "x" }, { kind: "public" })).rejects.toThrow();
  });
});

describe("listComments", () => {
  it("returns names and text without ids, flagging verified staff", async () => {
    h.admin = fakeAdmin({
      trip_comments: [
        { id: "x", trip_id: "t1", author_name: "Daniel Wolthers", author_profile_id: "secret", body: "Hi", rating: 5, created_at: "2027-07-10T10:00:00Z" },
        { id: "y", trip_id: "t1", author_name: "Daniel Wolthers", author_profile_id: null, body: "Fake", rating: null, created_at: "2027-07-10T11:00:00Z" },
      ],
    }).client;
    expect(await listComments("t1")).toEqual([
      { name: "Daniel Wolthers", body: "Hi", rating: 5, createdAt: "2027-07-10T10:00:00Z", isStaff: true },
      { name: "Daniel Wolthers", body: "Fake", rating: null, createdAt: "2027-07-10T11:00:00Z", isStaff: false },
    ]);
  });
});
