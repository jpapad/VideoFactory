// Ο Φάκελος Έργου: ένα αυτοτελές αντίγραφο ενός επεισοδίου, για αρχείο, μεταφορά σε άλλον
// υπολογιστή ή συνέχιση αργότερα. Χωρίς node: imports (το διαβάζουν server, UI και tests).
//
//   <φάκελος>/
//     project.json          όλο το επεισόδιο, το κανάλι, η φωνή και το timeline
//     assets/images/        οι εικόνες των σκηνών (scene-01.png …)
//     assets/audio/         ο ήχος των σκηνών (scene-01.mp3 …)
//     assets/music/         η μουσική υπόκρουση
//     assets/thumbnail.jpg  το thumbnail, αν υπάρχει
//     assets/logo.png       το λογότυπο του καναλιού, αν υπάρχει
//     exports/<όνομα>.mp4   το τελικό βίντεο, αν έχει γίνει render
import { z } from "zod";
import type {
  ChannelPreset,
  Episode,
  EpisodeStatus,
  SceneEffects,
  BrandClipsConfig,
  Series,
} from "../types/episode";
import type { SceneTiming } from "./scene-timeline";

export const PROJECT_FORMAT = "videofactory-project";
/** Αυξάνεται όταν αλλάζει η δομή του project.json με τρόπο που δεν διαβάζουν οι παλιές εκδόσεις. */
export const PROJECT_SCHEMA_VERSION = 1;
export const PROJECT_MANIFEST_FILE = "project.json";

export type ProjectFileKind =
  | "image"
  | "audio"
  | "music"
  | "thumbnail"
  | "logo"
  | "video";

export interface ProjectFileEntry {
  /** Σχετική διαδρομή μέσα στον φάκελο, π.χ. "assets/images/scene-01.png". */
  path: string;
  kind: ProjectFileKind;
  /** Για εικόνες και ήχο σκηνών. */
  sceneId?: string;
  bytes: number;
}

export interface ProjectVoiceSettings {
  /** Η φωνή του επεισοδίου (κενό: του καναλιού). */
  episodeVoiceId?: string;
  /** Η προεπιλεγμένη φωνή του καναλιού (κενό: ELEVENLABS_VOICE_ID). */
  channelVoiceId?: string;
  /** Σκηνές με δική τους φωνή: sceneId -> voiceId. */
  sceneVoiceIds: Record<string, string>;
}

export interface ProjectEffectsSummary {
  /** Τα εφέ του επεισοδίου· null = όπως πάντα. */
  episode: SceneEffects | null;
  /** Το Style Pack, αν τα εφέ του επεισοδίου ταιριάζουν ακριβώς με κάποιο. */
  stylePack: string | null;
  /** Σκηνές με δικά τους εφέ: sceneId -> override. */
  sceneOverrides: Record<string, SceneEffects>;
}

/**
 * Intro/Outro βίντεο, για ανάγνωση. Η πηγή είναι το episode.brandClips (και το channel.brandClips)·
 * τα ίδια τα MP4 είναι σταθερά αρχεία του Studio (public/assets/brand/) και δεν μπαίνουν στον φάκελο.
 */
export interface ProjectBrandClipsSummary {
  /** Η επιλογή του επεισοδίου· null = όπως το κανάλι. */
  episode: BrandClipsConfig | null;
  /** Τι ισχύει με το κανάλι του φακέλου. */
  resolved: { intro: boolean; outro: boolean };
  /** Τα αρχεία που χρειάζονται στο Studio που θα το ανοίξει. */
  expectedFiles: string[];
}

/** Το project.json. Οι διαδρομές των αρχείων στο episode είναι σχετικές με τον φάκελο. */
export interface ProjectManifest {
  format: typeof PROJECT_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  app: string;
  /** Η κατάσταση τη στιγμή του export. «exported»: το MP4 του φακέλου αντιστοιχεί στο περιεχόμενο. */
  status: EpisodeStatus;
  episode: Episode;
  /** Αντίγραφο του καναλιού (χρώματα, cardTheme, outroConfig, φωνή, λογότυπο). */
  channel: ChannelPreset;
  /**
   * Η σειρά του επεισοδίου μέσα στο κανάλι (το episode.seriesId δείχνει σε αυτήν). null: χωρίς
   * σειρά. Φάκελοι από παλιότερη έκδοση δεν έχουν καθόλου αυτό το πεδίο.
   */
  series: Pick<Series, "id" | "name" | "description" | "defaultVoiceId"> | null;
  voice: ProjectVoiceSettings;
  /**
   * Σύνοψη των εφέ εικόνας, για ανάγνωση. Η πηγή είναι το episode.effects και τα scenes[].effects·
   * φάκελοι από παλιότερη έκδοση δεν έχουν αυτό το πεδίο (και τα επεισόδια ανοίγουν χωρίς εφέ).
   */
  effects?: ProjectEffectsSummary;
  /** Intro/Outro βίντεο. Φάκελοι από παλιότερη έκδοση δεν το έχουν (ανοίγουν χωρίς clips). */
  brandClips?: ProjectBrandClipsSummary;
  timeline: { totalSec: number; estimated: boolean; scenes: SceneTiming[] };
  files: ProjectFileEntry[];
  /** Αρχεία που ανέφερε το επεισόδιο αλλά δεν βρέθηκαν στον δίσκο κατά το export. */
  missing: string[];
}

/** Σχετική διαδρομή αρχείου μέσα στον φάκελο: χωρίς «..», απόλυτες διαδρομές ή backslashes. */
const RELATIVE_PATH = /^(?:assets|exports)\/(?:[\p{L}\p{N}_.-]+\/)?[\p{L}\p{N}_-][\p{L}\p{N}_.-]*\.[a-z0-9]{2,5}$/u;

export function isPackagePath(value: string): boolean {
  return RELATIVE_PATH.test(value) && !value.includes("..");
}

/**
 * Πρώτος έλεγχος του project.json κατά την εισαγωγή. Το επεισόδιο και το κανάλι ελέγχονται
 * αναλυτικά μετά, αφού οι σχετικές διαδρομές γίνουν πραγματικά αρχεία της εφαρμογής.
 */
export const projectManifestSchema = z.object({
  format: z.literal(PROJECT_FORMAT, {
    error: "Δεν είναι project.json του VideoFactory Studio.",
  }),
  schemaVersion: z.number().int().positive(),
  exportedAt: z.string().max(40).optional(),
  status: z.enum(["draft", "audio-ready", "exported"]).optional(),
  episode: z.looseObject({
    title: z.string().max(300).optional(),
    presetId: z.string().max(64),
    scenes: z.array(z.looseObject({ id: z.string() })).max(500),
  }),
  channel: z.looseObject({ id: z.string().max(64) }).optional(),
  series: z
    .object({
      id: z.string().max(64),
      name: z.string().max(200),
      description: z.string().max(1000).optional(),
      defaultVoiceId: z.string().max(64).optional(),
    })
    .nullable()
    .optional()
    .catch(undefined),
  files: z
    .array(
      z.object({
        path: z.string().max(300),
        kind: z.enum(["image", "audio", "music", "thumbnail", "logo", "video"]),
        sceneId: z.string().max(64).optional(),
        bytes: z.number().nonnegative().optional(),
      }),
    )
    .max(2000)
    .optional(),
});

export type ParsedProjectManifest = z.infer<typeof projectManifestSchema>;

/** Ελέγχει τη μορφή και την έκδοση· καθαρά μηνύματα στα ελληνικά. */
export function parseProjectManifest(raw: unknown): ParsedProjectManifest {
  const result = projectManifestSchema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    if (issue.path[0] === "format") {
      throw new Error("Δεν είναι project.json του VideoFactory Studio.");
    }
    throw new Error(
      `Το project.json δεν έχει τη σωστή μορφή (${issue.path.join(".") || "ρίζα"}: ${issue.message}).`,
    );
  }
  if (result.data.schemaVersion > PROJECT_SCHEMA_VERSION) {
    throw new Error(
      `Ο φάκελος φτιάχτηκε από νεότερη έκδοση του Studio (schema ${result.data.schemaVersion}). Ενημέρωσε την εφαρμογή και δοκίμασε ξανά.`,
    );
  }
  return result.data;
}

/** Όνομα φακέλου από τον τίτλο: γράμματα (και ελληνικά), αριθμοί και παύλες. */
export function projectFolderName(episode: Pick<Episode, "id" | "title">): string {
  const slug = episode.title
    .normalize("NFC")
    .toLocaleLowerCase("el")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug ? `${slug}-${episode.id}` : episode.id;
}

/** "scene-01", "scene-12": η σειρά της σκηνής στο επεισόδιο. */
export const sceneFileBase = (index: number) =>
  `scene-${String(index + 1).padStart(2, "0")}`;

/** Η κατάληξη ενός URL της εφαρμογής, π.χ. "/audio/x.mp3?v=1" -> "mp3". */
export function urlExtension(url: string): string {
  return url.split("?")[0].split(".").pop()?.toLowerCase() ?? "";
}

/**
 * Τα αρχεία ενός φακέλου, όπως τα δίνει ο browser (webkitRelativePath) ή ένα zip: με ή χωρίς
 * τον εξωτερικό φάκελο. Βρίσκει το project.json και κάνει όλες τις διαδρομές σχετικές με αυτό.
 */
export function relativizePackageFiles<T>(
  files: ReadonlyMap<string, T>,
): Map<string, T> {
  const manifests = [...files.keys()]
    .map((name) => name.replaceAll("\\", "/"))
    .filter(
      (name) =>
        name === PROJECT_MANIFEST_FILE || name.endsWith(`/${PROJECT_MANIFEST_FILE}`),
    )
    .sort((a, b) => a.split("/").length - b.split("/").length);
  if (manifests.length === 0) {
    throw new Error(
      "Δεν βρέθηκε project.json. Διάλεξε τον φάκελο που έφτιαξε το «Export Φακέλου Έργου» (ή το .zip του).",
    );
  }
  const prefix = manifests[0].slice(0, -PROJECT_MANIFEST_FILE.length);
  const result = new Map<string, T>();
  for (const [name, value] of files) {
    const normalized = name.replaceAll("\\", "/");
    if (normalized.startsWith(prefix)) result.set(normalized.slice(prefix.length), value);
  }
  return result;
}
