import { stat } from "node:fs/promises";
import { parseFile } from "music-metadata";
import {
  BRAND_CLIP_FILE_PATTERN,
  BRAND_CLIP_KINDS,
  brandClipFileNames,
  buildBrandClipsProps,
  MAX_BRAND_CLIP_SECONDS,
  resolveBrandClipSettings,
  type BrandClipKind,
  type BrandClipsProps,
  type BrandClipStatus,
  type BrandClipStatuses,
} from "../lib/brand-clips";
import type { AspectRatio, ChannelPreset, Episode } from "../types/episode";
import { projectPath } from "./paths";

/** Η διαδρομή ενός clip στον δίσκο· null για όνομα που δεν επιτρέπεται. */
export function brandClipPath(fileName: string): string | null {
  if (!BRAND_CLIP_FILE_PATTERN.test(fileName)) return null;
  return projectPath("public", "assets", "brand", fileName);
}

/** Διάρκεια σε δευτερόλεπτα, ή null αν το αρχείο δεν διαβάζεται ως MP4. */
async function readDuration(filePath: string): Promise<number | null> {
  try {
    const { format } = await parseFile(/*turbopackIgnore: true*/ filePath, { duration: true, skipCovers: true });
    return format.duration && Number.isFinite(format.duration) && format.duration > 0
      ? format.duration
      : null;
  } catch {
    return null;
  }
}

/**
 * Η κατάσταση ενός clip: το πρώτο αρχείο που υπάρχει (π.χ. intro-9x16.mp4, μετά intro.mp4).
 * Δεν πετάει ποτέ: ένα αρχείο που λείπει ή είναι χαλασμένο απλώς δεν είναι available.
 */
export async function probeBrandClip(
  kind: BrandClipKind,
  aspectRatio: AspectRatio,
): Promise<BrandClipStatus> {
  const names = brandClipFileNames(kind, aspectRatio);
  for (const fileName of names) {
    const filePath = brandClipPath(fileName);
    const info = filePath ? await stat(/*turbopackIgnore: true*/ filePath).catch(() => null) : null;
    if (!filePath || !info?.isFile()) continue;
    const durationInSeconds = await readDuration(filePath);
    if (durationInSeconds === null) {
      return {
        kind,
        available: false,
        fileName,
        problem: `Το ${fileName} δεν διαβάζεται ως MP4· παραλείπεται.`,
      };
    }
    if (durationInSeconds > MAX_BRAND_CLIP_SECONDS) {
      return {
        kind,
        available: false,
        fileName,
        durationInSeconds,
        problem: `Το ${fileName} διαρκεί πάνω από ${MAX_BRAND_CLIP_SECONDS} δευτερόλεπτα· παραλείπεται.`,
      };
    }
    return {
      kind,
      available: true,
      fileName,
      url: `/api/brand-clips/${fileName}?v=${Math.round(info.mtimeMs)}`,
      durationInSeconds,
    };
  }
  const fileName = names[names.length - 1];
  return {
    kind,
    available: false,
    fileName,
    problem: `Λείπει το αρχείο public/assets/brand/${fileName}· παραλείπεται.`,
  };
}

export async function getBrandClipStatuses(
  aspectRatio: AspectRatio,
): Promise<BrandClipStatuses> {
  const [intro, outro] = await Promise.all(
    BRAND_CLIP_KINDS.map((kind) => probeBrandClip(kind, aspectRatio)),
  );
  return { intro, outro };
}

/**
 * Για το render: τα clips που είναι ενεργά και υπάρχουν, με απόλυτο URL. Ο server ελέγχει τον
 * δίσκο ο ίδιος (δεν εμπιστεύεται τον browser)· ένα ενεργό clip που λείπει παραλείπεται.
 */
export async function resolveRenderBrandClips(
  episode: Episode,
  preset: ChannelPreset,
  origin: string,
): Promise<BrandClipsProps | undefined> {
  const settings = resolveBrandClipSettings(episode, preset);
  if (!settings.intro.enabled && !settings.outro.enabled) return undefined;
  const statuses = await getBrandClipStatuses(preset.aspectRatio);
  for (const kind of BRAND_CLIP_KINDS) {
    const status = statuses[kind];
    if (settings[kind].enabled && !status.available) {
      console.warn(`${status.problem ?? kind} Το render συνεχίζει χωρίς αυτό.`);
    }
  }
  return buildBrandClipsProps(settings, statuses, preset.fps, origin);
}
