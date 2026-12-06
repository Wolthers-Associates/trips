// Browser only: shrinks a photo before it is uploaded, and makes the small copy the cards show.

/** The thumbnail's longest side, in px. */
export const THUMB_SIDE = 320;

export async function resizeToJpeg(file: File, maxSide = 2000): Promise<{ blob: Blob; width: number; height: number; thumb: Blob | null }> {
  if (!file.type.startsWith("image/")) throw new Error("NOT_A_PHOTO");
  let bitmap: ImageBitmap;
  try {
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch (e) {
      // An older engine may reject the option value; try once without options.
      if (!(e instanceof TypeError)) throw e;
      bitmap = await createImageBitmap(file);
    }
  } catch {
    throw new Error("NOT_A_PHOTO");
  }
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("NOT_A_PHOTO");
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) throw new Error("NOT_A_PHOTO");
    return { blob, width, height, thumb: await thumbnailOf(canvas, width, height) };
  } finally {
    bitmap.close();
  }
}

/** A 320 px copy of the resized photo; null if this browser can't make one (the card then shows the photo itself). */
async function thumbnailOf(source: HTMLCanvasElement, width: number, height: number): Promise<Blob | null> {
  try {
    const scale = Math.min(1, THUMB_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // One big step down: smooth it, or the text on a whiteboard shimmers.
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.7));
  } catch {
    return null;
  }
}
