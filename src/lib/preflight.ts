// Pre-Flight Quality Check: ό,τι αξίζει να δει ο χρήστης πριν περιμένει ένα render. Κανένας
// έλεγχος δεν εμποδίζει την εξαγωγή («Export Anyway»).
import type { ChannelPreset, Episode, Scene } from "../types/episode";
import type { PronunciationRule } from "../types/pronunciation";
import { resolveEpisodeLook } from "./episode-look";
import { normalizeOverlayCard } from "./overlay";
import {
  getAudioStatus,
  getClippedSeconds,
  getSceneTitle,
  getSpokenText,
} from "./scene";

export type PreflightStatus = "ok" | "warning";
export type PreflightCheckId = "images" | "audio" | "subtitles" | "safe-zones";

export interface PreflightIssue {
  /** Η σκηνή που αφορά, για γρήγορη μετάβαση. Λείπει για ρυθμίσεις όλου του επεισοδίου. */
  sceneId?: string;
  label: string;
  message: string;
}

export interface PreflightCheck {
  id: PreflightCheckId;
  title: string;
  status: PreflightStatus;
  summary: string;
  issues: PreflightIssue[];
}

/**
 * Πάνω από ~20 χαρακτήρες το δευτερόλεπτο ο θεατής δεν προλαβαίνει να διαβάσει (όριο που
 * χρησιμοποιούν οι επαγγελματικοί υπότιτλοι). Μετρά και τα κενά.
 */
export const MAX_CHARS_PER_SECOND = 20;
/** Μια σκηνή με τόσο κείμενο κρατά πολλή ώρα την ίδια εικόνα· καλύτερα να χωριστεί. */
export const MAX_SCENE_CHARACTERS = 260;

/**
 * Κανόνες για τα 9:16. Οι πλατφόρμες καλύπτουν το κάτω ~20% (τίτλος, λεζάντα), μια στήλη στα
 * δεξιά (like, σχόλια, κοινοποίηση) και μια λωρίδα επάνω (αναζήτηση, μενού). Οι κάρτες είναι
 * στημένες έξω από αυτές τις ζώνες, αλλά πολύ μεγάλο κείμενο τις μεγαλώνει προς τα εκεί.
 */
export const SAFE_ZONE_LIMITS = {
  titleCardHeading: 26,
  cardHeading: 40,
  cardSubheading: 50,
  ingredientsItems: 10,
  endScreenNext: 34,
} as const;

const sceneLabel = (scene: Scene, index: number) =>
  `Σκηνή ${index + 1} «${getSceneTitle(scene)}»`;

function check(
  id: PreflightCheckId,
  title: string,
  issues: PreflightIssue[],
  okSummary: string,
  warningSummary: (count: number) => string,
): PreflightCheck {
  return {
    id,
    title,
    status: issues.length > 0 ? "warning" : "ok",
    summary: issues.length > 0 ? warningSummary(issues.length) : okSummary,
    issues,
  };
}

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

function checkImages(scenes: Scene[]): PreflightCheck {
  const issues = scenes.flatMap((scene, index) =>
    scene.imageUrl
      ? []
      : [
          {
            sceneId: scene.id,
            label: sceneLabel(scene, index),
            message: "Χωρίς εικόνα: θα φανεί το διακοσμητικό φόντο του καναλιού.",
          },
        ],
  );
  return check(
    "images",
    "Εικόνες",
    issues,
    "Όλες οι σκηνές έχουν εικόνα.",
    (n) => `${plural(n, "σκηνή", "σκηνές")} χωρίς εικόνα.`,
  );
}

function checkAudio(
  scenes: Scene[],
  rules: readonly PronunciationRule[] | null,
): PreflightCheck {
  const issues: PreflightIssue[] = [];
  scenes.forEach((scene, index) => {
    const label = sceneLabel(scene, index);
    if (getSpokenText(scene) === "") return;
    const status = getAudioStatus(scene, rules);
    if (status === "missing") {
      issues.push({ sceneId: scene.id, label, message: "Χωρίς ήχο αφήγησης." });
      return;
    }
    if (status === "stale") {
      issues.push({
        sceneId: scene.id,
        label,
        message: "Ο ήχος είναι από παλιότερο κείμενο ή λεξικό: ξαναφτιάξ' τον.",
      });
    }
    const clipped = getClippedSeconds(scene);
    if (clipped > 0) {
      issues.push({
        sceneId: scene.id,
        label,
        message: `Η σκηνή κόβει ${clipped.toFixed(1).replace(".", ",")} δευτ. από το τέλος της αφήγησης.`,
      });
    }
    if (scene.audioMeta?.provider === "placeholder") {
      issues.push({
        sceneId: scene.id,
        label,
        message: "Δοκιμαστικός τόνος αντί για φωνή (χωρίς κλειδί ElevenLabs).",
      });
    }
  });
  return check(
    "audio",
    "Συγχρονισμός ήχου",
    issues,
    "Κάθε σκηνή έχει ενημερωμένη αφήγηση.",
    (n) => plural(n, "θέμα", "θέματα") + " στον ήχο.",
  );
}

function checkSubtitles(scenes: Scene[]): PreflightCheck {
  const issues: PreflightIssue[] = [];
  scenes.forEach((scene, index) => {
    const text = scene.narrationText.trim();
    if (!text) return;
    const label = sceneLabel(scene, index);
    const perSecond = text.length / scene.durationInSeconds;
    if (perSecond > MAX_CHARS_PER_SECOND) {
      issues.push({
        sceneId: scene.id,
        label,
        message: `${Math.round(perSecond)} χαρακτήρες το δευτερόλεπτο (άνετο: έως ${MAX_CHARS_PER_SECOND}). Συντόμευσε το κείμενο ή μεγάλωσε τη διάρκεια.`,
      });
    } else if (text.length > MAX_SCENE_CHARACTERS) {
      issues.push({
        sceneId: scene.id,
        label,
        message: `${text.length} χαρακτήρες σε μία σκηνή. Χώρισέ τη στα δύο για πιο ζωντανό ρυθμό.`,
      });
    }
  });
  return check(
    "subtitles",
    "Πυκνότητα υποτίτλων",
    issues,
    "Οι υπότιτλοι διαβάζονται άνετα.",
    (n) => `${plural(n, "σκηνή", "σκηνές")} με πολύ κείμενο.`,
  );
}

function checkSafeZones(
  episode: Episode,
  preset: ChannelPreset,
): PreflightCheck {
  if (preset.aspectRatio !== "9:16") {
    return {
      id: "safe-zones",
      title: "Safe zones (9:16)",
      status: "ok",
      summary: "Δεν αφορά τα 16:9.",
      issues: [],
    };
  }
  const limits = SAFE_ZONE_LIMITS;
  const issues: PreflightIssue[] = [];
  episode.scenes.forEach((scene, index) => {
    const card = normalizeOverlayCard(scene.overlayCard);
    if (!card) return;
    const label = sceneLabel(scene, index);
    const add = (message: string) =>
      issues.push({ sceneId: scene.id, label, message });
    const heading = card.heading?.length ?? 0;
    const subheading = card.subheading?.length ?? 0;
    switch (card.type) {
      case "title-card":
      case "intro-bumper":
        if (heading > limits.titleCardHeading) {
          add(
            `Ο τίτλος της κάρτας (${heading} χαρακτήρες) πιάνει πολλές γραμμές και φτάνει στη ζώνη των κουμπιών δεξιά.`,
          );
        }
        break;
      case "ingredients":
        if ((card.items?.length ?? 0) > limits.ingredientsItems) {
          add(
            `${card.items?.length} υλικά: η λίστα κατεβαίνει ως τη στήλη like/σχόλια. Μοίρασέ τα σε δύο σκηνές.`,
          );
        }
        break;
      case "end-screen-cta":
        if (subheading > limits.endScreenNext) {
          add(
            "Ο τίτλος του επόμενου βίντεο είναι μεγάλος και πλησιάζει τα κουμπιά δεξιά.",
          );
        }
        break;
      default:
        if (heading > limits.cardHeading || subheading > limits.cardSubheading) {
          add(
            "Πολύ κείμενο στην κάρτα: μεγαλώνει προς τα κουμπιά της πλατφόρμας. Συντόμευσέ το.",
          );
        }
    }
  });
  if (resolveEpisodeLook(episode, preset).watermarkText) {
    issues.push({
      label: "Υδατογράφημα",
      message:
        "Στα 9:16 η πάνω δεξιά γωνία μπορεί να την καλύπτουν τα εικονίδια αναζήτησης και μενού.",
    });
  }
  return check(
    "safe-zones",
    "Safe zones (9:16)",
    issues,
    "Κάρτες και υπότιτλοι μένουν έξω από το UI των πλατφορμών.",
    (n) => `${plural(n, "στοιχείο", "στοιχεία")} κοντά στις dead zones.`,
  );
}

/** Οι 4 έλεγχοι, με τη σειρά που εμφανίζονται. Με rules === null δεν κρίνεται ο «παλιός» ήχος. */
export function runPreflight({
  episode,
  preset,
  rules,
}: {
  episode: Episode;
  preset: ChannelPreset;
  rules: readonly PronunciationRule[] | null;
}): PreflightCheck[] {
  const scenes = [...episode.scenes].sort((a, b) => a.order - b.order);
  return [
    checkImages(scenes),
    checkAudio(scenes, rules),
    checkSubtitles(scenes),
    checkSafeZones({ ...episode, scenes }, preset),
  ];
}

export function countPreflightWarnings(checks: readonly PreflightCheck[]): number {
  return checks.reduce((sum, item) => sum + item.issues.length, 0);
}
