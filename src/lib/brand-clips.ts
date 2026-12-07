// Intro / Outro βίντεο από σταθερά αρχεία του project. Κοινή λογική για server, UI, Remotion και
// tests (χωρίς node: imports).
import { z } from "zod";
import type {
  AspectRatio,
  BrandClipsConfig,
  ChannelPreset,
  Episode,
} from "../types/episode";
import { getEpisodeDurationInFrames } from "./timing";

export const BRAND_CLIP_KINDS = ["intro", "outro"] as const;
export type BrandClipKind = (typeof BRAND_CLIP_KINDS)[number];

export const BRAND_CLIP_LABELS: Record<BrandClipKind, string> = {
  intro: "Intro βίντεο",
  outro: "Outro βίντεο",
};

/** Ο φάκελος των clips, σχετικά με το project. */
export const BRAND_CLIPS_FOLDER = "public/assets/brand";

/** Πάνω από αυτό ένα clip θεωρείται λάθος αρχείο (π.χ. ολόκληρο επεισόδιο) και παραλείπεται. */
export const MAX_BRAND_CLIP_SECONDS = 120;

/** Τα ονόματα αρχείων που επιτρέπονται: intro.mp4 ή intro-9x16.mp4 / intro-16x9.mp4 (το ίδιο για outro). */
export const BRAND_CLIP_FILE_PATTERN = /^(intro|outro)(?:-(?:16x9|9x16))?\.mp4$/;

const aspectSuffix = (aspectRatio: AspectRatio) =>
  aspectRatio === "9:16" ? "9x16" : "16x9";

/**
 * Τα αρχεία που ψάχνονται, με τη σειρά: πρώτα το ειδικό για τις αναλογίες του καναλιού
 * (intro-9x16.mp4), μετά το γενικό (intro.mp4).
 */
export function brandClipFileNames(
  kind: BrandClipKind,
  aspectRatio: AspectRatio,
): string[] {
  return [`${kind}-${aspectSuffix(aspectRatio)}.mp4`, `${kind}.mp4`];
}

/** Η κατάσταση ενός clip στον δίσκο, όπως την επιστρέφει ο server. */
export interface BrandClipStatus {
  kind: BrandClipKind;
  /** true μόνο όταν υπάρχει αρχείο με διάρκεια που διαβάζεται. */
  available: boolean;
  /** Το αρχείο που βρέθηκε (ή, αν λείπει, το γενικό όνομα που περιμένουμε). */
  fileName: string;
  /** /api/brand-clips/<αρχείο>?v=<mtime>, μόνο όταν available. */
  url?: string;
  durationInSeconds?: number;
  /** Γιατί δεν χρησιμοποιείται, για το UI. */
  problem?: string;
}

export type BrandClipStatuses = Record<BrandClipKind, BrandClipStatus>;

/** Ό,τι χρειάζεται η σύνθεση για ένα clip που θα παίξει. */
export interface BrandClipSegment {
  src: string;
  durationInFrames: number;
}

/** Τα clips που παίζουν πραγματικά (ενεργά και διαθέσιμα). Λείπει: τίποτα πριν/μετά τις σκηνές. */
export interface BrandClipsProps {
  intro?: BrandClipSegment;
  outro?: BrandClipSegment;
}

export const brandClipsConfigSchema = z
  .object({
    intro: z.boolean().optional().catch(undefined),
    outro: z.boolean().optional().catch(undefined),
  })
  .optional()
  .catch(undefined)
  .transform((value) => normalizeBrandClips(value));

/** Χωρίς κενά πεδία· undefined όταν δεν μένει τίποτα (όπως τα παλιά επεισόδια). */
export function normalizeBrandClips(
  config: BrandClipsConfig | null | undefined,
): BrandClipsConfig | undefined {
  if (!config) return undefined;
  const result: BrandClipsConfig = {};
  for (const kind of BRAND_CLIP_KINDS) {
    if (typeof config[kind] === "boolean") result[kind] = config[kind];
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

export type BrandClipSource = "episode" | "channel" | "default";

export interface ResolvedBrandClip {
  enabled: boolean;
  source: BrandClipSource;
}

/** Τι ισχύει για κάθε clip: επεισόδιο -> κανάλι -> όχι. */
export function resolveBrandClipSettings(
  episode: Pick<Episode, "brandClips">,
  preset: Pick<ChannelPreset, "brandClips">,
): Record<BrandClipKind, ResolvedBrandClip> {
  const resolve = (kind: BrandClipKind): ResolvedBrandClip => {
    const fromEpisode = episode.brandClips?.[kind];
    if (typeof fromEpisode === "boolean") return { enabled: fromEpisode, source: "episode" };
    const fromChannel = preset.brandClips?.[kind];
    if (typeof fromChannel === "boolean") return { enabled: fromChannel, source: "channel" };
    return { enabled: false, source: "default" };
  };
  return { intro: resolve("intro"), outro: resolve("outro") };
}

/** Frames ενός clip: προς τα κάτω, ώστε να μη ζητηθεί ποτέ καρέ μετά το τέλος του αρχείου. */
export function brandClipFrames(durationInSeconds: number, fps: number): number {
  return Math.max(1, Math.floor(durationInSeconds * fps));
}

/**
 * Τα clips της σύνθεσης: μόνο όσα είναι ενεργά ΚΑΙ υπάρχουν στον δίσκο. Ένα ενεργό clip που
 * λείπει απλώς παραλείπεται. Το origin μπαίνει μπροστά στο URL (στο render: http://127.0.0.1:…).
 */
export function buildBrandClipsProps(
  settings: Record<BrandClipKind, ResolvedBrandClip>,
  statuses: Partial<BrandClipStatuses> | null | undefined,
  fps: number,
  origin = "",
): BrandClipsProps | undefined {
  const result: BrandClipsProps = {};
  for (const kind of BRAND_CLIP_KINDS) {
    const status = statuses?.[kind];
    if (
      !settings[kind].enabled ||
      !status?.available ||
      !status.url ||
      !status.durationInSeconds ||
      status.durationInSeconds <= 0
    ) {
      continue;
    }
    result[kind] = {
      src: origin + status.url,
      durationInFrames: brandClipFrames(status.durationInSeconds, fps),
    };
  }
  return result.intro || result.outro ? result : undefined;
}

/** Ενεργό clip που δεν θα παίξει (λείπει ή δεν διαβάζεται): για προειδοποίηση στο UI. */
export function getMissingBrandClips(
  settings: Record<BrandClipKind, ResolvedBrandClip>,
  statuses: Partial<BrandClipStatuses> | null | undefined,
): BrandClipKind[] {
  if (!statuses) return [];
  return BRAND_CLIP_KINDS.filter(
    (kind) => settings[kind].enabled && statuses[kind] && !statuses[kind].available,
  );
}

export interface BrandClipsLayout {
  /** Frames του intro (0 χωρίς intro): εκεί ξεκινά η πρώτη σκηνή. */
  introFrames: number;
  /** Οι σκηνές, ακριβώς όπως χωρίς clips. */
  mainFrames: number;
  outroFrames: number;
  /** Το πρώτο frame του outro. */
  outroFrom: number;
  totalFrames: number;
}

/**
 * Πού μπαίνει τι. Οι σκηνές δεν αλλάζουν: απλώς μετατοπίζονται κατά introFrames.
 */
export function getBrandClipsLayout(
  episode: Pick<Episode, "scenes">,
  fps: number,
  brandClips: BrandClipsProps | undefined,
): BrandClipsLayout {
  const mainFrames = getEpisodeDurationInFrames(episode.scenes, fps);
  const introFrames = brandClips?.intro?.durationInFrames ?? 0;
  const outroFrames = brandClips?.outro?.durationInFrames ?? 0;
  return {
    introFrames,
    mainFrames,
    outroFrames,
    outroFrom: introFrames + mainFrames,
    totalFrames: introFrames + mainFrames + outroFrames,
  };
}

/** Η διάρκεια όλου του βίντεο (με intro και outro). */
export function getCompositionDurationInFrames(
  episode: Pick<Episode, "scenes">,
  fps: number,
  brandClips: BrandClipsProps | undefined,
): number {
  return getBrandClipsLayout(episode, fps, brandClips).totalFrames;
}
