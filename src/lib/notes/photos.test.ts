import { describe, expect, it, vi } from "vitest";
import { fakeAdmin } from "@/test/fake-admin";

const h = vi.hoisted(() => ({ admin: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.admin }));

import { signPhotoUrls } from "./photos";

describe("signPhotoUrls", () => {
  it("signs all paths in one call for an hour", async () => {
    const fake = fakeAdmin({});
    h.admin = fake.client;
    const out = await signPhotoUrls(["a/1.jpg", "a/2.jpg"]);
    expect(fake.storageCalls).toEqual([{ bucket: "visit-note-photos", op: "createSignedUrls", args: [["a/1.jpg", "a/2.jpg"], 3600] }]);
    expect(out.get("a/2.jpg")).toBe("https://storage.test/sign/a/2.jpg");
  });

  it("makes no call for no paths", async () => {
    const fake = fakeAdmin({});
    h.admin = fake.client;
    expect((await signPhotoUrls([])).size).toBe(0);
    expect(fake.storageCalls).toEqual([]);
  });

  it("leaves out entries that failed to sign", async () => {
    h.admin = {
      storage: { from: () => ({ createSignedUrls: async () => ({ data: [
        { path: "a/1.jpg", signedUrl: "https://s/1", error: null },
        { path: "a/2.jpg", signedUrl: "https://s/2", error: "Object not found" },
        { path: "a/3.jpg", signedUrl: null, error: null },
      ], error: null }) }) },
    };
    expect([...(await signPhotoUrls(["a/1.jpg", "a/2.jpg", "a/3.jpg"])).keys()]).toEqual(["a/1.jpg"]);
  });

  it("throws when Storage fails", async () => {
    h.admin = fakeAdmin({}, {}, { "storage:createSignedUrls": "down" }).client;
    await expect(signPhotoUrls(["a/1.jpg"])).rejects.toThrow("down");
  });
});
