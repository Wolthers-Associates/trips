import { afterEach, describe, expect, it, vi } from "vitest";
import { resizeToJpeg } from "./resize";

function stubBrowser(bitmap: { width: number; height: number } | Error, toBlobResult: Blob | null = new Blob(["x"], { type: "image/jpeg" })) {
  const close = vi.fn();
  const create = vi.fn(async (_f: unknown, _o?: unknown) => {
    if (bitmap instanceof Error) throw bitmap;
    return { ...bitmap, close };
  });
  vi.stubGlobal("createImageBitmap", create);
  const ctx = { drawImage: vi.fn() };
  const canvas = { width: 0, height: 0, getContext: () => ctx, toBlob: vi.fn((cb: (b: Blob | null) => void) => cb(toBlobResult)) };
  vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLElement);
  return { create, close, canvas, ctx };
}
const photo = (type = "image/png") => new File(["x"], "p.png", { type });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("resizeToJpeg", () => {
  it("shrinks 4000x3000 to 2000x1500 as jpeg at 0.85, honouring orientation, then closes the bitmap", async () => {
    const s = stubBrowser({ width: 4000, height: 3000 });
    const out = await resizeToJpeg(photo());
    expect([out.width, out.height, out.blob.type]).toEqual([2000, 1500, "image/jpeg"]);
    expect([s.canvas.width, s.canvas.height]).toEqual([2000, 1500]);
    expect(s.canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), "image/jpeg", 0.85);
    expect(s.create).toHaveBeenCalledWith(expect.anything(), { imageOrientation: "from-image" });
    expect(s.close).toHaveBeenCalled();
  });

  it("does not upscale", async () => {
    stubBrowser({ width: 1200, height: 900 });
    const out = await resizeToJpeg(photo());
    expect([out.width, out.height]).toEqual([1200, 900]);
  });

  it("retries without options when the engine rejects the option with a TypeError", async () => {
    const close = vi.fn();
    const create = vi.fn().mockRejectedValueOnce(new TypeError("bad option")).mockResolvedValueOnce({ width: 10, height: 10, close });
    vi.stubGlobal("createImageBitmap", create);
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["x"])) };
    vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLElement);
    await resizeToJpeg(photo());
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1]).toHaveLength(1);
  });

  it("refuses non-images without decoding", async () => {
    const s = stubBrowser({ width: 1, height: 1 });
    await expect(resizeToJpeg(photo("text/plain"))).rejects.toThrow("NOT_A_PHOTO");
    expect(s.create).not.toHaveBeenCalled();
  });

  it("throws NOT_A_PHOTO when decoding fails or toBlob gives null", async () => {
    stubBrowser(new Error("nope"));
    await expect(resizeToJpeg(photo())).rejects.toThrow("NOT_A_PHOTO");
    vi.restoreAllMocks();
    stubBrowser({ width: 10, height: 10 }, null);
    await expect(resizeToJpeg(photo())).rejects.toThrow("NOT_A_PHOTO");
  });
});
