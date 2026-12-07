// Το Timeline Σκηνών του Studio: πότε ξεκινά και πότε τελειώνει κάθε σκηνή, σε δευτερόλεπτα.
// Καθαρή λογική, χωρίς React και χωρίς node: imports, ώστε να τη χρησιμοποιούν το UI, ο server
// (project.json του Export Φακέλου Έργου) και τα tests.
import type { Scene } from "../types/episode";
import { getSpokenText } from "./scene";
import { WORDS_PER_SECOND } from "./script-split";
import { clampSceneSeconds } from "./timing";

/**
 * Από πού βγαίνει η διάρκεια μιας σκηνής:
 * - audio: η διάρκεια του ήχου της (όπως θα βγει και στο MP4),
 * - manual: όρισε ο χρήστης διάρκεια με το χέρι,
 * - estimate: δεν υπάρχει ήχος ακόμη· εκτίμηση από τις λέξεις του κειμένου εκφώνησης,
 * - fixed: σκηνή χωρίς κείμενο και χωρίς ήχο, με τη διάρκεια που έχει.
 */
export type SceneTimingSource = "audio" | "manual" | "estimate" | "fixed";

export interface SceneTiming {
  sceneId: string;
  /** Θέση στο επεισόδιο, από το 0. */
  index: number;
  startSec: number;
  durationSec: number;
  endSec: number;
  source: SceneTimingSource;
}

export interface SceneTimelineResult {
  scenes: SceneTiming[];
  /** Η συνολική διάρκεια του επεισοδίου, σε δευτερόλεπτα. */
  totalSec: number;
  /** true αν κάποια σκηνή έχει διάρκεια από εκτίμηση: το σύνολο είναι κατά προσέγγιση. */
  estimated: boolean;
}

/** Ελάχιστη διάρκεια εκτίμησης: όσο και οι σκηνές της Δημιουργίας από Ιδέα. */
const MIN_ESTIMATE_SECONDS = 2;
const BREAK_TAG = /<break\s+time\s*=\s*"(\d+(?:\.\d+)?)(m?s)"\s*\/?>/giu;

/** Στρογγυλεμένο στο 0,01, ώστε τα αθροίσματα να μη βγάζουν 5.999999. */
const round = (seconds: number) => Math.round(seconds * 100) / 100;

/**
 * Πόσο θα διαρκέσει η εκφώνηση ενός κειμένου, πριν φτιαχτεί ο ήχος: λέξεις / 2,5 το
 * δευτερόλεπτο, συν τις παύσεις <break time="…"/>. Τουλάχιστον 2 δευτερόλεπτα.
 */
export function estimateSpeechSeconds(text: string): number {
  let pauses = 0;
  const plain = text.replace(BREAK_TAG, (_match, value: string, unit: string) => {
    pauses += unit.toLowerCase() === "ms" ? Number(value) / 1000 : Number(value);
    return " ";
  });
  const words = plain.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
  if (words === 0 && pauses === 0) return 0;
  return clampSceneSeconds(
    Math.max(MIN_ESTIMATE_SECONDS, round(words / WORDS_PER_SECOND + pauses)),
  );
}

/** Η διάρκεια μιας σκηνής στο timeline και από πού προκύπτει. */
export function getSceneTiming(scene: Scene): {
  durationSec: number;
  source: SceneTimingSource;
} {
  if (scene.isDurationManual) {
    return { durationSec: scene.durationInSeconds, source: "manual" };
  }
  if (scene.audioUrl) {
    // Χωρίς χειροκίνητη διάρκεια, η σκηνή κρατά όσο ο ήχος της (episode-reducer: audio-generated).
    return {
      durationSec: clampSceneSeconds(
        scene.audioMeta?.durationInSeconds ?? scene.durationInSeconds,
      ),
      source: "audio",
    };
  }
  const estimate = estimateSpeechSeconds(getSpokenText(scene));
  if (estimate > 0) return { durationSec: estimate, source: "estimate" };
  return { durationSec: scene.durationInSeconds, source: "fixed" };
}

/**
 * Τα χρονικά σημεία όλων των σκηνών, με τη σειρά του επεισοδίου: κάθε σκηνή ξεκινά εκεί που
 * τελειώνει η προηγούμενη. Ξαναϋπολογίζεται σε κάθε αλλαγή (σειρά, κείμενο, ήχος, διάρκεια).
 */
export function computeSceneTimeline(
  scenes: readonly Scene[],
): SceneTimelineResult {
  const ordered = [...scenes].sort((a, b) => a.order - b.order);
  let cursor = 0;
  const timings = ordered.map((scene, index): SceneTiming => {
    const { durationSec, source } = getSceneTiming(scene);
    const startSec = round(cursor);
    cursor += durationSec;
    return {
      sceneId: scene.id,
      index,
      startSec,
      durationSec: round(durationSec),
      endSec: round(cursor),
      source,
    };
  });
  return {
    scenes: timings,
    totalSec: round(cursor),
    estimated: timings.some((timing) => timing.source === "estimate"),
  };
}

/** 6.4 -> "00:06", 75 -> "01:15", 3725 -> "1:02:05". */
export function formatTimecode(seconds: number): string {
  const total = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${String(minutes).padStart(2, "0")}:${rest}`;
}

/** Το χρονικό παράθυρο μιας σκηνής, π.χ. "00:00 – 00:06". */
export function formatTimeRange(timing: Pick<SceneTiming, "startSec" | "endSec">): string {
  return `${formatTimecode(timing.startSec)} – ${formatTimecode(timing.endSec)}`;
}

/** Η διάρκεια με ένα δεκαδικό, π.χ. "6,4″" (ή "≈6,4″" όταν είναι εκτίμηση). */
export function formatSceneSeconds(timing: Pick<SceneTiming, "durationSec" | "source">): string {
  const value = timing.durationSec.toLocaleString("el-GR", {
    maximumFractionDigits: 1,
  });
  return `${timing.source === "estimate" ? "≈" : ""}${value}″`;
}

/** Οι σκηνές με order 0, 1, 2… όπως είναι στη λίστα· ίδιο αντικείμενο όπου δεν αλλάζει τίποτα. */
export function renumberScenes(scenes: readonly Scene[]): Scene[] {
  return scenes.map((scene, order) =>
    scene.order === order ? scene : { ...scene, order },
  );
}

/**
 * Μετακινεί μια σκηνή σε άλλη θέση (π.χ. με drag & drop στο timeline). Οι υπόλοιπες σκηνές
 * κρατούν τη σχετική τους σειρά. Άγνωστο id ή ίδια θέση: η λίστα όπως ήταν.
 */
export function moveSceneTo(
  scenes: readonly Scene[],
  sceneId: string,
  toIndex: number,
): Scene[] {
  const from = scenes.findIndex((scene) => scene.id === sceneId);
  if (from < 0) return [...scenes];
  const target = Math.min(scenes.length - 1, Math.max(0, Math.trunc(toIndex)));
  if (target === from) return [...scenes];
  const next = [...scenes];
  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved);
  return renumberScenes(next);
}

/** Βάζει μια νέα σκηνή στη θέση index (π.χ. «μετά την επιλεγμένη»). */
export function insertSceneAt(
  scenes: readonly Scene[],
  scene: Scene,
  index: number,
): Scene[] {
  const at = Math.min(scenes.length, Math.max(0, Math.trunc(index)));
  return renumberScenes([...scenes.slice(0, at), scene, ...scenes.slice(at)]);
}
