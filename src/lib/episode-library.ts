// Η βιβλιοθήκη επεισοδίων: ό,τι χρειάζονται και ο server και ο browser. Χωρίς node: imports.
import type {
  Episode,
  EpisodeStatus,
  PresetId,
  Scene,
} from "../types/episode";
import type { PronunciationRule } from "../types/pronunciation";
import { getAudioStatus, getSpokenText } from "./scene";
import { getEpisodeDurationInFrames } from "./timing";

export const EPISODE_STATUS_LABELS: Record<EpisodeStatus, string> = {
  draft: "Draft",
  "audio-ready": "Audio Ready",
  exported: "Exported",
};

export const EPISODE_STATUSES = Object.keys(
  EPISODE_STATUS_LABELS,
) as EpisodeStatus[];

/** Τα πεδία που γράφει μόνο ο server. Ό,τι στείλει ο browser γι' αυτά αγνοείται. */
export const SERVER_OWNED_FIELDS = [
  "status",
  "updatedAt",
  "exportedVideoUrl",
  "thumbnailUrl",
  "exportFingerprint",
] as const satisfies readonly (keyof Episode)[];

export type ServerOwnedFields = Pick<
  Episode,
  (typeof SERVER_OWNED_FIELDS)[number]
>;

export function withoutServerFields(episode: Episode): Episode {
  const copy = { ...episode };
  for (const key of SERVER_OWNED_FIELDS) delete copy[key];
  return copy;
}

/**
 * Το περιεχόμενο που καθορίζει το MP4: τα πάντα εκτός από id, τίτλο, SEO και τα πεδία του server.
 * Ως σταθερό JSON (ταξινομημένα κλειδιά), ώστε το ίδιο περιεχόμενο να δίνει πάντα το ίδιο κείμενο.
 */
export function getRenderedContent(episode: Episode): string {
  const content: Record<string, unknown> = { ...withoutServerFields(episode) };
  delete content.id;
  delete content.title;
  delete content.seo;
  const stable = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
          .map((key) => [key, stable((value as Record<string, unknown>)[key])]),
      );
    }
    return value;
  };
  return JSON.stringify(stable(content));
}

/**
 * Draft: λείπει ήχος ή κάποιος ήχος είναι από παλιότερο κείμενο/λεξικό.
 * Audio Ready: κάθε σκηνή με κείμενο έχει ενημερωμένο ήχο. (Το "exported" το αποφασίζει ο
 * server, συγκρίνοντας με το αποτύπωμα του τελευταίου render.)
 */
export function computeContentStatus(
  episode: Episode,
  rules: readonly PronunciationRule[],
): Exclude<EpisodeStatus, "exported"> {
  const spoken = episode.scenes.filter((scene) => getSpokenText(scene) !== "");
  if (spoken.length === 0) return "draft";
  return spoken.every((scene) => getAudioStatus(scene, rules) === "ready")
    ? "audio-ready"
    : "draft";
}

/** Ό,τι δείχνει η λίστα της βιβλιοθήκης, χωρίς να φορτωθεί όλο το επεισόδιο. */
export interface EpisodeSummary {
  id: string;
  title: string;
  presetId: PresetId;
  /** Η σειρά του καναλιού, αν ανήκει σε κάποια. */
  seriesId?: string;
  status: EpisodeStatus;
  updatedAt: string | null;
  sceneCount: number;
  durationInSeconds: number;
  /** Το thumbnail ή, αν δεν υπάρχει, η πρώτη εικόνα σκηνής. */
  previewImageUrl: string | null;
  thumbnailUrl: string | null;
  exportedVideoUrl: string | null;
}

export function summarizeEpisode(episode: Episode, fps = 30): EpisodeSummary {
  return {
    id: episode.id,
    title: episode.title,
    presetId: episode.presetId,
    ...(episode.seriesId ? { seriesId: episode.seriesId } : {}),
    status: episode.status ?? "draft",
    updatedAt: episode.updatedAt ?? null,
    sceneCount: episode.scenes.length,
    durationInSeconds:
      episode.scenes.length === 0
        ? 0
        : getEpisodeDurationInFrames(episode.scenes, fps) / fps,
    previewImageUrl:
      episode.thumbnailUrl ??
      episode.scenes.find((scene) => scene.imageUrl)?.imageUrl ??
      null,
    thumbnailUrl: episode.thumbnailUrl ?? null,
    exportedVideoUrl: episode.exportedVideoUrl ?? null,
  };
}

/** Νέο id επεισοδίου: γίνεται όνομα αρχείου (data/episodes/<id>.json, exports/<id>.mp4). */
export function createEpisodeId(): string {
  return `ep-${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
}

export function createBlankEpisode(presetId: PresetId, title = ""): Episode {
  return { id: createEpisodeId(), title, presetId, scenes: [] };
}

/**
 * Το περιεχόμενο ενός επεισοδίου με νέο id και νέα ids σκηνών. Τα αρχεία (ήχος, εικόνες) τα
 * αντιγράφει ο server και ενημερώνει τα URLs μέσω του sceneIdMap.
 */
export function cloneEpisodeContent(
  source: Episode,
  {
    id = createEpisodeId(),
    title,
    makeSceneId = () => crypto.randomUUID(),
  }: { id?: string; title?: string; makeSceneId?: () => string } = {},
): { episode: Episode; sceneIdMap: Map<string, string> } {
  const sceneIdMap = new Map<string, string>();
  const scenes: Scene[] = source.scenes.map((scene) => {
    const newId = makeSceneId();
    sceneIdMap.set(scene.id, newId);
    return structuredClone({ ...scene, id: newId });
  });
  const episode: Episode = {
    ...structuredClone(withoutServerFields(source)),
    id,
    title: title ?? source.title,
    scenes,
  };
  return { episode, sceneIdMap };
}

export function duplicateTitle(title: string): string {
  return `${title.trim() || "Χωρίς τίτλο"} (αντίγραφο)`.slice(0, 300);
}
