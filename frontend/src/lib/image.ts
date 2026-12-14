// Shrinking pictures in the browser before they are sent: profile photos are stored as tiny base64
// strings, document photos go to storage as JPEG small enough for mobile data.

async function drawScaled(file: Blob, maxSide: number): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not supported");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return canvas;
}

/** Downscales + re-encodes as JPEG for a base64 profile photo: a phone photo becomes a few dozen KB. */
export async function resizeImageToDataUrl(file: File, maxDim = 400, quality = 0.82): Promise<string> {
  return (await drawScaled(file, maxDim)).toDataURL("image/jpeg", quality);
}

/** A document photo as JPEG, at most `maxSide` px on its longer side — still readable when printed. */
export async function compressToJpegBlob(file: Blob, maxSide = 2560, quality = 0.85): Promise<Blob> {
  const canvas = await drawScaled(file, maxSide);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("JPEG encoding failed"))), "image/jpeg", quality);
  });
}

/** Width and height of a picture, without keeping it decoded. */
export async function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}
