// Browser only: shrinks a photo before it is uploaded.
export async function resizeToJpeg(file: File, maxSide = 2000): Promise<{ blob: Blob; width: number; height: number }> {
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
    return { blob, width, height };
  } finally {
    bitmap.close();
  }
}
