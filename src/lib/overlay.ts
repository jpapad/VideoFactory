// Δεδομένα και κανονικοποίηση των καρτών. Χωρίς Remotion: το χρησιμοποιούν και ο server
// και ο browser. Το animation είναι στο overlay-animation.ts.
import type { OverlayCardType, SceneOverlayCard } from "../types/episode";

/** Οι κάρτες των Milestones 3–4. Η πλήρης λίστα, με τις νεότερες, είναι το OVERLAY_CARD_TYPES. */
export const OVERLAY_TYPES = [
  "none",
  "title-card",
  "lower-third",
  "ingredients",
  "step-badge",
  "fact-callout",
  "end-screen-cta",
] as const satisfies readonly OverlayCardType[];

/** Όλοι οι τύποι καρτών: αυτούς δέχονται το schema, το LLM και το UI. */
export const OVERLAY_CARD_TYPES = [
  ...OVERLAY_TYPES,
  "intro-bumper",
] as const satisfies readonly OverlayCardType[];

export const OVERLAY_LABELS: Record<(typeof OVERLAY_TYPES)[number], string> = {
  none: "Χωρίς κάρτα",
  "title-card": "Κάρτα τίτλου",
  "lower-third": "Lower third (πρόσωπο, τόπος, χρονιά)",
  ingredients: "Υλικά συνταγής",
  "step-badge": "Badge βήματος (π.χ. Βήμα 2 • 180°C • 45')",
  "fact-callout": "Fact callout (στατιστικό, φράση, μυστικό επιτυχίας)",
  "end-screen-cta": "Κάρτα κλεισίματος (εγγραφή & επόμενο βίντεο)",
};

export const OVERLAY_CARD_LABELS: Record<OverlayCardType, string> = {
  ...OVERLAY_LABELS,
  "intro-bumper": "Intro bumper (λογότυπο & όνομα καναλιού, τίτλος)",
};

export const MAX_OVERLAY_TEXT = 120;
export const MAX_OVERLAY_ITEMS = 16;

/** Τα κείμενα που δείχνει η κάρτα κλεισίματος όταν ο χρήστης δεν έγραψε δικά του. */
export const END_SCREEN_DEFAULT_CTA = "Κάνε εγγραφή για περισσότερα βίντεο";
export const END_SCREEN_BUTTON = "Εγγραφή";
export const END_SCREEN_BUTTON_DONE = "Εγγράφηκες";
export const END_SCREEN_NEXT_LABEL = "Επόμενο";

/** Καθαρίζει μια κάρτα· επιστρέφει undefined αν δεν έχει τίποτα να δείξει. */
export function normalizeOverlayCard(
  card: SceneOverlayCard | undefined,
): SceneOverlayCard | undefined {
  if (!card || card.type === "none") return undefined;
  const clean = (value?: string) =>
    value?.replace(/\s+/gu, " ").trim().slice(0, MAX_OVERLAY_TEXT) || undefined;
  const heading = clean(card.heading);
  const subheading = clean(card.subheading);
  const items = (card.items ?? [])
    .map((item) => clean(item))
    .filter((item): item is string => Boolean(item))
    .slice(0, MAX_OVERLAY_ITEMS);

  if (card.type === "ingredients") {
    return items.length > 0
      ? { type: card.type, heading, subheading, items }
      : undefined;
  }
  // Το όνομα του καναλιού έρχεται από το preset, άρα η κάρτα κλεισίματος και η κάρτα εισαγωγής
  // έχουν πάντα κάτι να δείξουν.
  if (card.type === "end-screen-cta" || card.type === "intro-bumper") {
    return { type: card.type, heading, subheading };
  }
  // Ένα fact callout χωρίς το ίδιο το στοιχείο θα ήταν σκέτο badge.
  if (card.type === "fact-callout") {
    return heading ? { type: card.type, heading, subheading } : undefined;
  }
  return heading || subheading
    ? { type: card.type, heading, subheading }
    : undefined;
}

/**
 * Ο κεντρικός τίτλος του placeholder (σκηνή χωρίς εικόνα) θα έβγαινε διπλός ή κάτω από την
 * κάρτα. Μόνο το badge βήματος, που είναι στη γωνία, δεν συγκρούεται μαζί του.
 */
export function showsPlaceholderTitle(
  card: SceneOverlayCard | undefined,
): boolean {
  return !card || card.type === "step-badge";
}

/** Το κείμενο του badge: «Βήμα 2 • 180°C • 45'». */
export function formatStepBadge(card: SceneOverlayCard): string {
  return [card.heading, card.subheading].filter(Boolean).join(" • ");
}

/**
 * «Βήμα 1: Καβουρδίζουμε το σιμιγδάλι», «ΒΗΜΑ 1 — Προετοιμασία», «Step 2 - Bake» -> badge
 * («Βήμα 1») και καθαρός τίτλος. Χωρίς διαχωριστικό (π.χ. «Βήμα 2» σκέτο, όπως στα παλιά
 * επεισόδια) δεν υπάρχει τίτλος και η κάρτα μένει ένα badge.
 */
export function splitStepBadge(card: SceneOverlayCard): {
  label: string;
  title?: string;
} {
  const heading = (card.heading ?? "").trim();
  const match =
    /^((?:βήμα|βημα|step)\s*\d{1,2})\s*(?::|—|–|-|·|\.|\|)\s*(\S.*)$/iu.exec(heading);
  if (!match) return { label: heading };
  return { label: match[1].replace(/\s+/gu, " "), title: match[2].trim() };
}

/** Όλο το κείμενο της κάρτας, για να φορτωθούν τα σωστά subsets γραμματοσειράς. */
export function getOverlayText(card: SceneOverlayCard | undefined): string {
  if (!card) return "";
  const extra =
    card.type === "end-screen-cta"
      ? [
          END_SCREEN_DEFAULT_CTA,
          END_SCREEN_BUTTON,
          END_SCREEN_BUTTON_DONE,
          END_SCREEN_NEXT_LABEL,
        ]
      : [];
  return [card.heading, card.subheading, ...(card.items ?? []), ...extra]
    .filter(Boolean)
    .join(" ");
}

/** Ο αριθμός στην αρχή ενός fact callout, με την ελληνική γραφή του (1.200 / 2,5). */
export interface LeadingNumber {
  value: number;
  decimals: number;
  /** Αν γράφτηκε με τελείες χιλιάδων (1.200), το count-up κρατά την ίδια μορφή. */
  grouped: boolean;
  /** Ό,τι ακολουθεί τον αριθμό, π.χ. " χρόνια" ή "°C". */
  rest: string;
}

/**
 * «1.200 χρόνια» -> 1200 και " χρόνια". Μόνο όταν ο αριθμός στέκεται μόνος του (ακολουθεί κενό,
 * %, ° ή τέλος), ώστε το «1/3» ή το «3D» να μη μετρηθούν.
 */
export function parseLeadingNumber(text: string): LeadingNumber | null {
  const match = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(?=$|[\s%°‰+])/u.exec(
    text,
  );
  if (!match) return null;
  const integer = Number(match[1].replaceAll(".", ""));
  const fraction = match[2] ?? "";
  return {
    value: integer + (fraction ? Number(`0.${fraction}`) : 0),
    decimals: fraction.length,
    grouped: match[1].includes("."),
    rest: text.slice(match[0].length),
  };
}

/** Ο αριθμός σε ένα σημείο του count-up (progress 0..1), στην ίδια μορφή με το πρωτότυπο. */
export function formatCountUp(number: LeadingNumber, progress: number): string {
  const p = Math.min(1, Math.max(0, progress));
  const current = number.value * p;
  const fixed = current.toFixed(number.decimals);
  const [integer, fraction] = fixed.split(".");
  const digits = number.grouped
    ? integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
    : integer;
  return (fraction ? `${digits},${fraction}` : digits) + number.rest;
}

/** Τα αρχικά του καναλιού για το «avatar» της κάρτας κλεισίματος (π.χ. «ΙΜ»), χωρίς τόνους. */
export function getChannelInitials(name: string): string {
  const words = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .split(/[\s&+\-–—|/·.,]+/u)
    .filter((word) => /^\p{L}/u.test(word));
  const initials = (words.length > 1 ? [words[0], words[1]] : words)
    .map((word) => word[0])
    .join("");
  return initials.toLocaleUpperCase("el") || name.trim().slice(0, 2);
}
