import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ upload: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ storage: { from: h.from } }) }));

import { uploadNotePhoto } from "./upload";

describe("uploadNotePhoto", () => {
  it("uploads to the private bucket through the signed token", async () => {
    h.upload.mockResolvedValue({ data: {}, error: null });
    h.from.mockReturnValue({ uploadToSignedUrl: h.upload });
    const blob = new Blob(["x"]);
    await uploadNotePhoto("n/p.jpg", "tok", blob);
    expect(h.from).toHaveBeenCalledWith("visit-note-photos");
    expect(h.upload).toHaveBeenCalledWith("n/p.jpg", "tok", blob, { contentType: "image/jpeg" });
  });

  it("throws when Storage reports an error", async () => {
    h.upload.mockResolvedValue({ data: null, error: { message: "offline" } });
    h.from.mockReturnValue({ uploadToSignedUrl: h.upload });
    await expect(uploadNotePhoto("n/p.jpg", "tok", new Blob())).rejects.toThrow("offline");
  });
});
