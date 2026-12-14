import { compressToJpegBlob, imageSize } from "./image";

// Same limits as the server (backend/app/models/document.py); checked here so a phone on mobile data
// never sends a file the server would refuse anyway.
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_PAGES = 5;
const MAX_SIDE = 2560;
const COMPRESS_OVER_BYTES = 3 * 1024 * 1024;

export type FileProblem = "format" | "too_large";
export type PageKind = "application/pdf" | "image/jpeg" | "image/png";

/** A page ready to send: the (possibly shrunk) file and its real type. */
export interface PreparedPage {
  blob: Blob;
  kind: PageKind;
  name: string;
}

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((b, i) => bytes[i] === b);
}

/** What the file really is, from its first bytes — the same test the server makes. HEIC and anything
 *  else is "format": iPhones send JPEG from the camera button, but a HEIC picked from files can't go. */
export async function sniffKind(file: Blob): Promise<PageKind | null> {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (startsWith(head, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (startsWith(head, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  return null;
}

function jpegName(name: string): string {
  const base = name.replace(/\.[^.]+$/, "") || "photo";
  return `${base}.jpg`;
}

/**
 * Turns a chosen file into a page, or says why it can't be one.
 * Camera photos always become JPEG ≤ 2560 px; pictures from files are shrunk only when large
 * (longer side > 2560 px or over 3 MB); PDFs go as they are.
 */
export async function prepareFile(file: File, fromCamera: boolean): Promise<PreparedPage | FileProblem> {
  const kind = await sniffKind(file);
  if (kind === null) return "format";
  if (kind === "application/pdf") {
    return file.size > MAX_FILE_BYTES ? "too_large" : { blob: file, kind, name: file.name };
  }
  let needsShrink = fromCamera || file.size > COMPRESS_OVER_BYTES;
  if (!needsShrink) {
    const { width, height } = await imageSize(file);
    needsShrink = Math.max(width, height) > MAX_SIDE;
  }
  if (!needsShrink) {
    return file.size > MAX_FILE_BYTES ? "too_large" : { blob: file, kind, name: file.name };
  }
  const jpeg = await compressToJpegBlob(file, MAX_SIDE);
  if (jpeg.size > MAX_FILE_BYTES) return "too_large";
  return { blob: jpeg, kind: "image/jpeg", name: jpegName(file.name) };
}
