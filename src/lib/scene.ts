import type {
  ChannelPreset,
  MotionType,
  Scene,
  SceneOverlayCard,
} from "../types/episode";
import type { PronunciationRule } from "../types/pronunciation";
import { applyPronunciationDictionary } from "./pronunciation";
import type { SceneDraft } from "./script-split";
import { DEFAULT_SCENE_SECONDS } from "./timing";

export const MOTION_LABELS: Record<MotionType, string> = {
  "zoom-in": "Zoom In",
  "zoom-out": "Zoom Out",
  "pan-left": "Pan Left",
  "pan-right": "Pan Right",
};

export function createScene(order: number, preset: ChannelPreset): Scene {
  return {
    id: crypto.randomUUID(),
    order,
    title: "",
    narrationText: "",
    ttsText: "",
    imageUrl: "",
    motionType: preset.defaultMotion,
    durationInSeconds: DEFAULT_SCENE_SECONDS,
  };
}

export function getSceneTitle(scene: Scene): string {
  return scene.title?.trim() || `Σκηνή ${scene.order + 1}`;
}

/** Το κείμενο που πραγματικά στέλνεται για εκφώνηση. */
export function getSpokenText(scene: Scene): string {
  return scene.ttsText.trim() || scene.narrationText.trim();
}

/** Ό,τι στέλνεται στο /api/scenes/audio: το κείμενο εκφώνησης περασμένο από το λεξικό προφοράς. */
export function getTtsInput(
  scene: Scene,
  rules: readonly PronunciationRule[],
): string {
  return applyPronunciationDictionary(getSpokenText(scene), rules);
}

export type AudioStatus = "missing" | "stale" | "ready";

/**
 * "stale" όταν άλλαξε το κείμενο ή κάποιος κανόνας του λεξικού που το αφορά.
 * Με rules === null (το λεξικό φορτώνει ακόμη) δεν κρίνουμε, για να μην αναβοσβήνει η ένδειξη.
 */
export function getAudioStatus(
  scene: Scene,
  rules: readonly PronunciationRule[] | null,
): AudioStatus {
  if (!scene.audioUrl) return "missing";
  if (rules === null) return "ready";
  return scene.audioMeta?.sourceText === getTtsInput(scene, rules)
    ? "ready"
    : "stale";
}

/** Νέες σκηνές από το Script -> Σκηνές, με order μετά τις υπάρχουσες. */
export function scenesFromDrafts(
  drafts: readonly (SceneDraft & {
    imagePrompt?: string;
    overlayCard?: SceneOverlayCard;
  })[],
  firstOrder: number,
): Scene[] {
  return drafts.map((draft, index) => ({
    id: crypto.randomUUID(),
    order: firstOrder + index,
    title: draft.title,
    narrationText: draft.narrationText,
    ttsText: draft.ttsText,
    imageUrl: "",
    motionType: draft.motionType,
    durationInSeconds: draft.durationInSeconds,
    ...(draft.imagePrompt ? { imagePrompt: draft.imagePrompt } : {}),
    ...(draft.overlayCard ? { overlayCard: draft.overlayCard } : {}),
  }));
}

/**
 * Οι σκηνές που χρειάζονται (ξανά) ήχο: χωρίς ήχο ή με ήχο από παλιότερο κείμενο ή λεξικό.
 * Σκηνές χωρίς κείμενο παραλείπονται, γιατί δεν έχουν τι να εκφωνήσουν.
 */
export function getScenesNeedingAudio(
  scenes: readonly Scene[],
  rules: readonly PronunciationRule[],
): Scene[] {
  return scenes.filter(
    (scene) =>
      getSpokenText(scene) !== "" && getAudioStatus(scene, rules) !== "ready",
  );
}

/** Όλα τα Midjourney prompts, αριθμημένα με τον τίτλο κάθε σκηνής, για μία αντιγραφή. */
export function collectImagePrompts(scenes: readonly Scene[]): string {
  return scenes
    .filter((scene) => scene.imagePrompt?.trim())
    .map(
      (scene) =>
        `#${scene.order + 1} ${getSceneTitle(scene)}\n${scene.imagePrompt!.trim()}`,
    )
    .join("\n\n");
}

/** Πόσα δευτερόλεπτα αφήγησης κόβονται επειδή η σκηνή είναι πιο σύντομη από τον ήχο. */
export function getClippedSeconds(scene: Scene): number {
  if (!scene.audioUrl || !scene.audioMeta) return 0;
  const clipped = scene.audioMeta.durationInSeconds - scene.durationInSeconds;
  return clipped > 0.05 ? clipped : 0;
}
