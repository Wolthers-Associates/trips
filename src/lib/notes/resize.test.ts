import { afterEach, describe, expect, it, vi } from "vitest";
import { resizeToJpeg } from "./resize";

type FakeCanvas = { width: number; height: number; getContext: () => unknown; toBlob: ReturnType<typeof vi.fn> };

/** `thumbResult` is what the second canvas (the thumbnail) gives; a function throws. */
function stubBrowser(
  bitmap: { width: number; height: number } | Error,
  toBlobResult: Blob | null = new Blob(["x"], { type: "image/jpeg" }),
  thumbResult: Blob | null | (() => never) = new Blob(["t"], { type: "image/jpeg" }),
) {
  const close = vi.fn();
  const create = vi.fn(async (_f: unknown, _o?: unknown) => {
    if (bitmap instanceof Error) throw bitmap;
    return { ...bitmap, close };
  });
  vi.stubGlobal("createImageBitmap", create);
  const ctx = { drawImage: vi.fn() };
  const thumbCtx = { drawImage: vi.fn(), imageSmoothingQuality: "low" };
  const canvases: FakeCanvas[] = [];
  vi.spyOn(document, "createElement").mockImplementation(() => {
    const first = canvases.length === 0;
    const result = first ? toBlobResult : thumbResult;
    const canvas: FakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => (first ? ctx : thumbCtx),
      toBlob: vi.fn((cb: (b: Blob | null) => void) => (typeof result === "function" ? result() : cb(result))),
    };
    canvases.push(canvas);
    return canvas as unknown as HTMLElement;
  });
  return { create, close, get canvas() { return canvases[0]; }, get thumbCanvas() { return canvases[1]; }, ctx, thumbCtx };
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

  it("makes a thumbnail too: 320 px on its longest side, jpeg at 0.7, drawn from the resized photo", async () => {
    const s = stubBrowser({ width: 3000, height: 4000 });
    const out = await resizeToJpeg(photo());
    expect(out.thumb).toBeInstanceOf(Blob);
    expect([s.thumbCanvas.width, s.thumbCanvas.height]).toEqual([240, 320]);
    expect(s.thumbCanvas.toBlob).toHaveBeenCalledWith(expect.any(Function), "image/jpeg", 0.7);
    expect(s.thumbCtx.drawImage).toHaveBeenCalledWith(s.canvas, 0, 0, 240, 320);
    expect(s.thumbCtx.imageSmoothingQuality).toBe("high");
  });

  it("does not upscale a small photo's thumbnail", async () => {
    const s = stubBrowser({ width: 200, height: 100 });
    await resizeToJpeg(photo());
    expect([s.thumbCanvas.width, s.thumbCanvas.height]).toEqual([200, 100]);
  });

  it("still gives the photo when the thumbnail can't be made", async () => {
    stubBrowser({ width: 1200, height: 900 }, undefined, null);
    const out = await resizeToJpeg(photo());
    expect([out.width, out.height, out.thumb]).toEqual([1200, 900, null]);
    vi.restoreAllMocks();
    stubBrowser({ width: 1200, height: 900 }, undefined, () => {
      throw new Error("out of memory");
    });
    expect((await resizeToJpeg(photo())).thumb).toBeNull();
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
