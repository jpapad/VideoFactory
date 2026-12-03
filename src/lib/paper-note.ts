// Η κάρτα υποτίτλων «paper-note-top»: κομμένο φύλλο τετραδίου στην κορυφή του κάδρου.
// Χωρίς Remotion και χωρίς Math.random(): οι οδοντωτές άκρες βγαίνουν από σταθερό seed (το
// κείμενο της σκηνής), άρα ίδιες σε κάθε render.
import type { AspectRatio, SubtitleStyleId } from "../types/episode";
import { createRandom } from "./visual-effects";

export const PAPER_NOTE_COLORS = {
  paper: "#F4EFE6",
  ink: "#1C1917",
  /** Οι γραμμές του τετραδίου: πολύ διακριτικές. */
  rule: "rgba(70, 110, 160, 0.16)",
  /** Η κόκκινη κάθετη γραμμή περιθωρίου. */
  margin: "rgba(196, 48, 43, 0.55)",
} as const;

/** Serif για κείμενο σώματος: Noto Serif (τοπικά, με ελληνικά), αλλιώς Merriweather ή Georgia. */
export const PAPER_NOTE_FONT_STACK =
  '"Noto Serif Variable", "Merriweather", Georgia, serif';

export interface PaperNoteLayout {
  /** Απόσταση από πάνω, ως ποσοστό του ύψους· έξω από τη ζώνη του UI των πλατφορμών. */
  topRatio: number;
  widthRatio: number;
  fontSize: number;
  lineHeight: number;
  /** Χαρακτήρες ανά γραμμή και ανά κάρτα (έως 3 γραμμές). */
  charsPerLine: number;
  maxChars: number;
}

/** Μεγέθη σε pixels της σύνθεσης (1920×1080 / 1080×1920). */
export const PAPER_NOTE_LAYOUTS: Record<AspectRatio, PaperNoteLayout> = {
  // Στα Shorts/Reels/TikTok το πάνω ~9% έχει τα tabs και την κάμερα της εφαρμογής.
  "9:16": {
    topRatio: 0.11,
    widthRatio: 0.86,
    fontSize: 52,
    lineHeight: 1.5,
    charsPerLine: 26,
    maxChars: 78,
  },
  "16:9": {
    topRatio: 0.05,
    widthRatio: 0.6,
    fontSize: 44,
    lineHeight: 1.5,
    charsPerLine: 38,
    maxChars: 112,
  },
};

/**
 * Πόσο κατεβαίνουν οι κάρτες της σκηνής (ποσοστό του ύψους) όταν οι υπότιτλοι είναι η χάρτινη
 * κάρτα στην κορυφή: πάνε στο μέρος που άφησε ελεύθερο, ώστε να μην πέφτουν η μία πάνω στην άλλη.
 */
export const PAPER_NOTE_CARD_OFFSET: Record<AspectRatio, number> = {
  "9:16": 0.22,
  "16:9": 0.24,
};

export function getOverlayOffset(
  subtitleStyle: SubtitleStyleId,
  aspectRatio: AspectRatio,
): number {
  return subtitleStyle === "paper-note-top" ? PAPER_NOTE_CARD_OFFSET[aspectRatio] : 0;
}

/** FNV-1a: ένας αριθμός από το κείμενο, ώστε κάθε σκηνή να έχει το δικό της «σκίσιμο». */
export function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Πόσο βαθιά μπαίνουν τα «δόντια» του σκισμένου χαρτιού, σε % του ύψους της κάρτας. */
export const PAPER_TEAR_DEPTH = 2.4;
const TEETH = 34;

const pct = (value: number) => `${Number(value.toFixed(2))}%`;

/**
 * Το clip-path του φύλλου: ίσιες πλευρές, ακανόνιστες (σκισμένες) πάνω και κάτω άκρες.
 * Οι κορυφές απέχουν λίγο από το 0%/100%, ώστε κανένα δόντι να μη βγαίνει έξω από την κάρτα.
 */
export function paperTearClipPath(seed: number): string {
  const random = createRandom(seed ^ 0x5eed);
  const edge = (y: (depth: number) => number) =>
    Array.from({ length: TEETH + 1 }, (_, index) => {
      const x = (index / TEETH) * 100;
      // Εναλλάξ ψηλά και χαμηλά, με τυχαίο (αλλά σταθερό) βάθος: μοιάζει με σκισμένο χαρτί.
      const depth = (index % 2 === 0 ? 0.15 : 0.55) + random() * 0.45;
      return [x, y(Math.min(1, depth) * PAPER_TEAR_DEPTH)] as const;
    });
  const top = edge((depth) => depth);
  const bottom = edge((depth) => 100 - depth).reverse();
  return `polygon(${[...top, ...bottom].map(([x, y]) => `${pct(x)} ${pct(y)}`).join(", ")})`;
}

/** Μια μικρή, σταθερή κλίση (μοίρες), σαν φύλλο που κολλήθηκε με το χέρι. */
export function paperTilt(seed: number): number {
  const random = createRandom(seed ^ 0x7117);
  return Number(((random() - 0.5) * 1.6).toFixed(2));
}
