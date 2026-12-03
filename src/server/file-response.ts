import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";

export const CONTENT_TYPES: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

function parseRange(header: string | null, size: number) {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]));
  const end =
    match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return { start, end, satisfiable: start <= end && start < size };
}

/**
 * Σερβίρει ένα αρχείο του δίσκου με υποστήριξη Range (για seek σε ήχο και βίντεο).
 * Η διαδρομή πρέπει να έχει ήδη ελεγχθεί από αυτόν που καλεί.
 */
export async function fileResponse(
  request: Request,
  filePath: string | null,
): Promise<Response> {
  const contentType = filePath
    ? CONTENT_TYPES[path.extname(filePath).toLowerCase()]
    : undefined;
  const info = filePath ? await stat(filePath).catch(() => null) : null;
  if (!filePath || !contentType || !info?.isFile()) {
    return new Response("Not found", { status: 404 });
  }

  const headers = new Headers({
    "content-type": contentType,
    "accept-ranges": "bytes",
    "cache-control": "no-cache",
    "x-content-type-options": "nosniff",
  });
  // Ένα SVG που ανοίγει απευθείας δεν εκτελεί τίποτα και δεν φορτώνει τίποτα εξωτερικό.
  if (contentType === "image/svg+xml") {
    headers.set(
      "content-security-policy",
      "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    );
  }
  const range = parseRange(request.headers.get("range"), info.size);
  if (range && !range.satisfiable) {
    headers.set("content-range", `bytes */${info.size}`);
    return new Response(null, { status: 416, headers });
  }

  const { start, end } = range ?? { start: 0, end: info.size - 1 };
  headers.set("content-length", String(end - start + 1));
  if (range) headers.set("content-range", `bytes ${start}-${end}/${info.size}`);

  const body = Readable.toWeb(
    createReadStream(filePath, { start, end, signal: request.signal }),
  ) as ReadableStream<Uint8Array>;
  return new Response(body, { status: range ? 206 : 200, headers });
}
