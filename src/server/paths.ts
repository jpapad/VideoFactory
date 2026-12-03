import path from "node:path";

/** Οι φάκελοι του public/ που γράφει η εφαρμογή όσο τρέχει. */
export const MEDIA_FOLDERS = ["audio", "assets", "exports", "music"] as const;
export type MediaFolder = (typeof MEDIA_FOLDERS)[number];

export function isMediaFolder(value: string): value is MediaFolder {
  return (MEDIA_FOLDERS as readonly string[]).includes(value);
}

/**
 * Ο φάκελος του project. Τα tests ορίζουν VIDEOFACTORY_ROOT σε προσωρινό φάκελο, ώστε να μην
 * αγγίζουν το πραγματικό λεξικό ή το public/.
 */
export function getProjectRoot(): string {
  // Το turbopackIgnore εμποδίζει το build να ιχνηλατήσει όλο το project ως εξάρτηση.
  return (
    process.env.VIDEOFACTORY_ROOT || /*turbopackIgnore: true*/ process.cwd()
  );
}

export function projectPath(...segments: string[]): string {
  return path.join(/*turbopackIgnore: true*/ getProjectRoot(), ...segments);
}

/** Επιστρέφει null αν το όνομα δεν είναι απλό όνομα αρχείου (π.χ. περιέχει ".."). */
export function mediaPath(
  folder: MediaFolder,
  fileName: string,
): string | null {
  if (!/^[A-Za-z0-9_-]+\.[a-z0-9]+$/.test(fileName)) return null;
  return projectPath("public", folder, fileName);
}

/** "/audio/abc.mp3?v=123" -> απόλυτη διαδρομή στον δίσκο. */
export function mediaUrlToPath(url: string): string | null {
  const [, folder, fileName, ...rest] = url.split("?")[0].split("/");
  if (!folder || !fileName || rest.length > 0 || !isMediaFolder(folder)) {
    return null;
  }
  return mediaPath(folder, fileName);
}
