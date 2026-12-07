import { parseBuffer } from "music-metadata";
import { rm } from "node:fs/promises";
import type { MusicTrack } from "../lib/music";
import { UserFacingError } from "./http";
import { saveMedia } from "./media-store";
import { mediaUrlToPath } from "./paths";

export const MAX_MUSIC_BYTES = 50 * 1024 * 1024;
const MAX_NAME_LENGTH = 120;

type MusicExtension = "mp3" | "wav" | "m4a";

const MIME_TYPES: Record<MusicExtension, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
};

/** Ο τύπος κρίνεται από τα bytes, όχι από το όνομα ή το MIME που δηλώνει ο browser. */
export function detectContainer(data: Buffer): MusicExtension | null {
  if (
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WAVE"
  ) {
    return "wav";
  }
  if (data.subarray(4, 8).toString("ascii") === "ftyp") return "m4a";
  const hasId3 = data.subarray(0, 3).toString("ascii") === "ID3";
  const hasFrameSync = data[0] === 0xff && (data[1] & 0xe0) === 0xe0;
  if (hasId3 || hasFrameSync) return "mp3";
  return null;
}

/** Μόνο για εμφάνιση στο UI: ποτέ δεν χρησιμοποιείται σε διαδρομή αρχείου. */
export function sanitizeTrackName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? "";
  const clean = base
    .replace(/\.(mp3|wav|m4a)$/i, "")
    .replace(/[\p{Cc}\p{Cf}]/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, MAX_NAME_LENGTH);
  return clean || "Μουσική";
}

function assertMusicSize(bytes: number): void {
  if (bytes === 0) throw new UserFacingError("Το αρχείο είναι κενό.");
  if (bytes > MAX_MUSIC_BYTES) {
    throw new UserFacingError("Η μουσική ξεπερνά τα 50 MB.", 413);
  }
}

export async function saveUploadedMusic(file: File): Promise<MusicTrack> {
  assertMusicSize(file.size);
  return saveMusicBuffer(
    Buffer.from(await file.arrayBuffer()),
    sanitizeTrackName(file.name),
  );
}

/**
 * Ο κοινός δρόμος για κάθε μουσική που μπαίνει στο public/music/ (upload, τοπική βιβλιοθήκη,
 * download): ελέγχει ότι είναι πραγματικά ήχος (την αποκωδικοποιεί, δεν κοιτάζει μόνο την
 * κεφαλίδα), την αποθηκεύει με τυχαίο όνομα και επιστρέφει τη διάρκειά της.
 */
export async function saveMusicBuffer(
  data: Buffer,
  name: string,
): Promise<MusicTrack> {
  assertMusicSize(data.length);
  const extension = detectContainer(data);
  const unsupported = new UserFacingError(
    "Επιτρέπονται μόνο αρχεία ήχου MP3, WAV ή M4A.",
    415,
  );
  if (!extension) throw unsupported;

  let duration: number | undefined;
  try {
    const { format } = await parseBuffer(
      data,
      { mimeType: MIME_TYPES[extension], size: data.length },
      { duration: true },
    );
    // Ένα MP4 βίντεο έχει κι αυτό κεφαλίδα ftyp· εδώ δεχόμαστε μόνο σκέτο ήχο.
    if (format.hasVideo || format.hasAudio === false) throw unsupported;
    duration = format.duration;
  } catch (error) {
    if (error === unsupported) throw error;
    throw new UserFacingError(
      "Το αρχείο ήχου είναι κατεστραμμένο ή δεν διαβάζεται.",
      415,
      {
        cause: error,
      },
    );
  }
  if (!duration || !Number.isFinite(duration)) {
    throw new UserFacingError(
      "Δεν ήταν δυνατό να μετρηθεί η διάρκεια του ήχου.",
      415,
    );
  }

  const url = await saveMedia({
    folder: "music",
    id: crypto.randomUUID(),
    extension,
    otherExtensions: [],
    data,
  });
  return { url, name, durationInSeconds: duration };
}

/** Σβήνει ένα αρχείο του public/music/. Δέχεται μόνο URL αυτού του φακέλου. */
export async function deleteMusicFile(url: string): Promise<void> {
  const filePath = url.startsWith("/music/") ? mediaUrlToPath(url) : null;
  if (!filePath) throw new UserFacingError("Μη έγκυρο URL μουσικής.");
  try {
    await rm(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new UserFacingError("Το αρχείο μουσικής δεν βρέθηκε.", 404);
    }
    throw error;
  }
}
