import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ upload: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ storage: { from: h.from } }) }));

import { uploadNoteAudio, uploadNotePhoto } from "./upload";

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

describe("uploadNoteAudio", () => {
  it("uploads to the audio bucket, replacing a part sent twice", async () => {
    h.upload.mockResolvedValue({ data: {}, error: null });
    h.from.mockReturnValue({ uploadToSignedUrl: h.upload });
    const blob = new Blob(["x"]);
    await uploadNoteAudio("n/p.m4a", "tok", blob, "audio/mp4");
    expect(h.from).toHaveBeenCalledWith("visit-note-audio");
    expect(h.upload).toHaveBeenCalledWith("n/p.m4a", "tok", expect.any(Blob), { contentType: "audio/mp4", upsert: true });
  });

  it("sends the body as the base type, not the recorder's (Storage takes a Blob's own type over contentType)", async () => {
    h.upload.mockResolvedValue({ data: {}, error: null });
    h.from.mockReturnValue({ uploadToSignedUrl: h.upload });
    const blob = new Blob(["opus-bytes"], { type: "audio/webm;codecs=opus" });
    await uploadNoteAudio("n/p.webm", "tok", blob, "audio/webm");
    const body = h.upload.mock.calls.at(-1)![2] as Blob;
    expect(body.type).toBe("audio/webm");
    expect(body.size).toBe(blob.size);
  });

  it("throws when Storage reports an error", async () => {
    h.upload.mockResolvedValue({ data: null, error: { message: "offline" } });
    h.from.mockReturnValue({ uploadToSignedUrl: h.upload });
    await expect(uploadNoteAudio("n/p.m4a", "tok", new Blob(), "audio/mp4")).rejects.toThrow("offline");
  });
});
