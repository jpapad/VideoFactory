import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  MUSIC_LIBRARY_CATEGORIES,
  type LibraryTrack,
  type MusicLibraryCategory,
  type MusicTrack,
  type OnlineTrack,
} from "../lib/music";
import { UserFacingError } from "./http";
import { MAX_MUSIC_BYTES, sanitizeTrackName, saveMusicBuffer } from "./music";
import { projectPath } from "./paths";

// --- Τοπική βιβλιοθήκη: public/music/presets/<κατηγορία>/

const AUDIO_FILE = /\.(mp3|wav|m4a)$/i;
const MAX_FILE_NAME = 200;

function libraryDir(category: MusicLibraryCategory): string {
  return projectPath("public", "music", "presets", category);
}

export function isLibraryCategory(
  value: string,
): value is MusicLibraryCategory {
  return (MUSIC_LIBRARY_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Η διαδρομή ενός αρχείου της βιβλιοθήκης, ή null αν το όνομα δεν είναι σκέτο όνομα αρχείου
 * ήχου μέσα στον φάκελο της κατηγορίας (π.χ. "..", "/", κρυφό αρχείο, άλλη κατάληξη).
 */
export function resolveLibraryFile(
  category: string,
  file: string,
): string | null {
  if (!isLibraryCategory(category)) return null;
  if (
    !file ||
    file.length > MAX_FILE_NAME ||
    file !== path.basename(file) ||
    file.includes("\\") ||
    file.includes("/") ||
    file.startsWith(".") ||
    /[\p{Cc}]/u.test(file) ||
    !AUDIO_FILE.test(file)
  ) {
    return null;
  }
  // Όπως το mediaPath: η διαδρομή χτίζεται από το projectPath, και ελέγχεται ξανά ότι μένει
  // ακριβώς μέσα στον φάκελο της κατηγορίας.
  const filePath = projectPath("public", "music", "presets", category, file);
  return path.dirname(filePath) === libraryDir(category) ? filePath : null;
}

export async function listMusicLibrary(): Promise<
  Record<MusicLibraryCategory, LibraryTrack[]>
> {
  const entries = await Promise.all(
    MUSIC_LIBRARY_CATEGORIES.map(async (category) => {
      const names = await readdir(libraryDir(category)).catch(() => []);
      const tracks: LibraryTrack[] = [];
      for (const file of names.sort((a, b) => a.localeCompare(b, "el"))) {
        const filePath = resolveLibraryFile(category, file);
        const info = filePath
          ? await stat(/*turbopackIgnore: true*/ filePath).catch(() => null)
          : null;
        if (!info?.isFile() || info.size === 0 || info.size > MAX_MUSIC_BYTES) {
          continue;
        }
        tracks.push({
          category,
          file,
          name: sanitizeTrackName(file),
          sizeInBytes: info.size,
        });
      }
      return [category, tracks] as const;
    }),
  );
  return Object.fromEntries(entries) as Record<
    MusicLibraryCategory,
    LibraryTrack[]
  >;
}

/**
 * Αντιγράφει ένα κομμάτι της βιβλιοθήκης στο public/music/ με τυχαίο όνομα, περνώντας από
 * τον ίδιο έλεγχο με τα uploads. Το επεισόδιο δείχνει μετά στο αντίγραφο, όπως σε κάθε μουσική.
 */
export async function copyLibraryTrack(
  category: string,
  file: string,
): Promise<MusicTrack> {
  const filePath = resolveLibraryFile(category, file);
  if (!filePath) throw new UserFacingError("Μη έγκυρο κομμάτι βιβλιοθήκης.");
  const info = await stat(/*turbopackIgnore: true*/ filePath).catch(() => null);
  if (!info?.isFile()) {
    throw new UserFacingError("Το κομμάτι δεν βρέθηκε στη βιβλιοθήκη.", 404);
  }
  if (info.size > MAX_MUSIC_BYTES) {
    throw new UserFacingError("Η μουσική ξεπερνά τα 50 MB.", 413);
  }
  return saveMusicBuffer(
    await readFile(/*turbopackIgnore: true*/ filePath),
    sanitizeTrackName(file),
  );
}

// --- Free To Use (https://freetouse.com/api)

export const FREE_TO_USE_API = "https://api.freetouse.com/v3";
const SEARCH_TIMEOUT_MS = 15_000;
const DOWNLOAD_TIMEOUT_MS = 60_000;
const SEARCH_LIMIT = 24;

/** Μόνο από εδώ κατεβαίνει ήχος: το CDN του Free To Use, μέσω https. */
const FILE_HOST = /^[a-z0-9-]+\.data\.freetouse\.com$/;

const trackSchema = z.object({
  id: z.string().uuid(),
  title: z.string().max(200),
  is_premium: z.boolean(),
  duration: z.number().nonnegative(),
  genre: z.string().nullish(),
  artists: z
    .array(z.tuple([z.number(), z.object({ name: z.string().max(200) })]))
    .default([]),
  thumbnails: z.object({ sm: z.string().optional() }).partial().nullish(),
  files: z.object({ mp3: z.string().optional() }).partial().nullish(),
});
type FreeToUseTrack = z.infer<typeof trackSchema>;

const offline = (cause?: unknown) =>
  new UserFacingError(
    "Δεν υπάρχει σύνδεση με το Free To Use. Δοκίμασε ξανά ή διάλεξε από την τοπική βιβλιοθήκη.",
    502,
    { cause },
  );

/** Επιτρέπεται μόνο https URL στο CDN του Free To Use, και για αρχείο μόνο του ίδιου κομματιού. */
export function isAllowedFreeToUseUrl(raw: string, trackId?: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) {
    return false;
  }
  if (!FILE_HOST.test(url.hostname)) return false;
  return trackId ? url.pathname.startsWith(`/music/tracks/${trackId}/`) : true;
}

function artistNames(track: FreeToUseTrack): string {
  return (
    [...track.artists]
      .sort((a, b) => a[0] - b[0])
      .map(([, artist]) => artist.name.trim())
      .filter(Boolean)
      .join(", ") || "Free To Use"
  );
}

/** Το attribution που ζητά το Free To Use για δωρεάν χρήση, στην περιγραφή του βίντεο. */
export function freeToUseAttribution(title: string, artist: string): string {
  return `Music from Free To Use\nSource: https://freetouse.com/music\n${title} by ${artist}`;
}

async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(SEARCH_TIMEOUT_MS)]),
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw offline(error);
  }
  if (response.status === 404) {
    throw new UserFacingError("Το κομμάτι δεν βρέθηκε στο Free To Use.", 404);
  }
  if (!response.ok) {
    throw new UserFacingError(
      `Το Free To Use απάντησε με σφάλμα ${response.status}.`,
      502,
    );
  }
  return response.json().catch(() => {
    throw new UserFacingError(
      "Το Free To Use επέστρεψε μη αναγνώσιμη απάντηση.",
      502,
    );
  });
}

export async function searchFreeToUse(
  query: string,
  signal: AbortSignal,
): Promise<OnlineTrack[]> {
  const url = `${FREE_TO_USE_API}/music/tracks/search?query=${encodeURIComponent(query)}&limit=${SEARCH_LIMIT}`;
  const body = (await getJson(url, signal)) as { data?: unknown };
  const tracks = Array.isArray(body?.data) ? body.data : [];
  const results: OnlineTrack[] = [];
  for (const raw of tracks) {
    const parsed = trackSchema.safeParse(raw);
    if (!parsed.success) continue;
    const track = parsed.data;
    const previewUrl = track.files?.mp3;
    // Τα premium θέλουν πληρωμένη άδεια· δεν τα δείχνουμε ως δωρεάν επιλογή.
    if (
      track.is_premium ||
      !previewUrl ||
      !isAllowedFreeToUseUrl(previewUrl, track.id)
    ) {
      continue;
    }
    const cover = track.thumbnails?.sm;
    results.push({
      id: track.id,
      title: track.title,
      artist: artistNames(track),
      durationInSeconds: track.duration,
      genre: track.genre ?? undefined,
      previewUrl,
      coverUrl: cover && isAllowedFreeToUseUrl(cover) ? cover : undefined,
    });
  }
  return results;
}

/** Κατεβάζει με όριο μεγέθους: σταματά μόλις ξεπεραστεί, χωρίς να φορτώσει όλο το αρχείο. */
async function downloadWithLimit(
  url: string,
  signal: AbortSignal,
): Promise<Buffer> {
  let response: Response;
  try {
    response = await fetch(url, {
      cache: "no-store",
      // Χωρίς redirects: ένα redirect θα μπορούσε να στείλει το download σε άλλο host.
      redirect: "error",
      signal: AbortSignal.any([
        signal,
        AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      ]),
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw offline(error);
  }
  if (!response.ok || !response.body) {
    throw new UserFacingError(
      `Το κατέβασμα του κομματιού απέτυχε (${response.status}).`,
      502,
    );
  }
  const declared = Number(response.headers.get("content-length"));
  if (declared > MAX_MUSIC_BYTES) {
    await response.body.cancel();
    throw new UserFacingError("Η μουσική ξεπερνά τα 50 MB.", 413);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_MUSIC_BYTES) {
      await reader.cancel();
      throw new UserFacingError("Η μουσική ξεπερνά τα 50 MB.", 413);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/**
 * «Use Track»: ο browser στέλνει μόνο το id. Ο server ξαναδιαβάζει το κομμάτι από το API,
 * απορρίπτει τα premium, κατεβάζει μόνο από το CDN του Free To Use και ελέγχει τον ήχο όπως
 * κάθε upload.
 */
export async function downloadFreeToUseTrack(
  trackId: string,
  signal: AbortSignal,
): Promise<MusicTrack> {
  const body = (await getJson(
    `${FREE_TO_USE_API}/music/tracks/${encodeURIComponent(trackId)}`,
    signal,
  )) as { data?: unknown };
  const parsed = trackSchema.safeParse(body?.data);
  if (!parsed.success || parsed.data.id !== trackId) {
    throw new UserFacingError("Το Free To Use επέστρεψε άγνωστο κομμάτι.", 502);
  }
  const track = parsed.data;
  if (track.is_premium) {
    throw new UserFacingError(
      "Αυτό το κομμάτι είναι premium και χρειάζεται πληρωμένη άδεια από το Free To Use.",
      403,
    );
  }
  const fileUrl = track.files?.mp3;
  if (!fileUrl || !isAllowedFreeToUseUrl(fileUrl, trackId)) {
    throw new UserFacingError(
      "Το αρχείο του κομματιού δεν είναι σε αναμενόμενη διεύθυνση του Free To Use.",
      502,
    );
  }

  const data = await downloadWithLimit(fileUrl, signal);
  const artist = artistNames(track);
  const saved = await saveMusicBuffer(
    data,
    sanitizeTrackName(`${track.title} – ${artist}`),
  );
  return {
    ...saved,
    attribution: freeToUseAttribution(track.title, artist),
    sourceUrl: "https://freetouse.com/music",
  };
}
