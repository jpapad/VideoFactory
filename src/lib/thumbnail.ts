// Thumbnail Studio: διαστάσεις, διάταξη κειμένου και χρώματα. Χωρίς DOM, ώστε να ελέγχεται με
// tests· το canvas του browser δίνει μόνο τη μέτρηση πλάτους κειμένου (measure).
import type { ChannelTheme } from "../types/episode";
import { mostReadable } from "./color";

export const THUMBNAIL_WIDTH = 1280;
export const THUMBNAIL_HEIGHT = 720;
export const MAX_THUMBNAIL_TITLE = 70;
export const MAX_THUMBNAIL_BADGE = 28;

/** Το αρχείο ξεχωριστού φόντου (public/assets/): ανήκει στο επεισόδιο και σβήνεται μαζί του. */
export function thumbnailBackgroundId(episodeId: string): string {
  return `thumbbg-${episodeId}`.slice(0, 64);
}

export type ThumbnailTextPosition = "left" | "center" | "bottom";

export const THUMBNAIL_POSITION_LABELS: Record<ThumbnailTextPosition, string> = {
  left: "Αριστερά",
  center: "Κέντρο",
  bottom: "Κάτω",
};

const MARGIN = 72;
const TITLE_SIZES = [132, 118, 104, 92, 80, 70, 62, 56, 50];
const MAX_LINES = 3;
const BADGE_FONT = 32;
const BADGE_PADDING_X = 22;
const BADGE_HEIGHT = 56;
const BADGE_GAP = 22;

/**
 * Κεφαλαία όπως γράφονται στα ελληνικά: χωρίς τόνους και πνεύματα («Ο μύθος» -> «Ο ΜΥΘΟΣ»).
 * Τα διαλυτικά μένουν (ΠΡΩΤΕΪΝΗ).
 */
export function toThumbnailCase(text: string, uppercase: boolean): string {
  const clean = text.replace(/\s+/gu, " ").trim();
  if (!uppercase) return clean;
  return (
    clean
      .normalize("NFD")
      // Μετά από ελληνικό γράμμα φεύγουν τόνοι, περισπωμένη, πνεύματα και υπογεγραμμένη· μένουν
      // μόνο τα διαλυτικά (U+0308). Τα λατινικά (CAFÉ) δεν αλλάζουν.
      .replace(
        /(\p{Script=Greek})(\p{M}+)/gu,
        (_match, letter: string, marks: string) =>
          letter + marks.replace(/[^̈]/gu, ""),
      )
      .toLocaleUpperCase("el")
      .normalize("NFC")
  );
}

/** Η περιοχή της εικόνας που γεμίζει το καρέ χωρίς παραμόρφωση (object-fit: cover). */
export function coverRect(
  sourceWidth: number,
  sourceHeight: number,
  width = THUMBNAIL_WIDTH,
  height = THUMBNAIL_HEIGHT,
): { sx: number; sy: number; sw: number; sh: number } {
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const sw = width / scale;
  const sh = height / scale;
  return { sx: (sourceWidth - sw) / 2, sy: (sourceHeight - sh) / 2, sw, sh };
}

export type Measure = (text: string, fontSize: number) => number;

/** Λέξεις σε γραμμές έως maxWidth. Μια λέξη μεγαλύτερη από το πλάτος μένει μόνη της. */
export function wrapWords(
  text: string,
  maxWidth: number,
  fontSize: number,
  measure: Measure,
): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ").filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined && measure(`${last} ${word}`, fontSize) <= maxWidth) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      lines.push(word);
    }
  }
  return lines;
}

export interface ThumbnailLayout {
  fontSize: number;
  lineHeight: number;
  align: "left" | "center";
  /** x της αρχής (left) ή του κέντρου (center) και y της γραμμής βάσης. */
  lines: { text: string; x: number; y: number }[];
  badge: {
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
    fontSize: number;
  } | null;
  /** Μπορεί να ξεχειλίσει μόνο αν μία λέξη δεν χωρά ούτε με τα μικρότερα γράμματα. */
  overflows: boolean;
}

/**
 * Ο τίτλος γίνεται όσο πιο μεγάλος χωρά σε έως 3 γραμμές. Αριστερά πιάνει το 56% του πλάτους
 * (το θέμα της εικόνας μένει δεξιά), στο κέντρο και κάτω όλο το πλάτος.
 */
export function layoutThumbnail({
  title,
  badge,
  position,
  measureTitle,
  measureBadge,
}: {
  title: string;
  badge: string;
  position: ThumbnailTextPosition;
  measureTitle: Measure;
  measureBadge: Measure;
}): ThumbnailLayout {
  const maxWidth =
    position === "left"
      ? Math.round(THUMBNAIL_WIDTH * 0.56)
      : THUMBNAIL_WIDTH - 2 * MARGIN;
  const fits = (lines: string[], size: number) =>
    lines.length <= MAX_LINES &&
    lines.every((line) => measureTitle(line, size) <= maxWidth);

  let fontSize = TITLE_SIZES.at(-1)!;
  let lines = wrapWords(title, maxWidth, fontSize, measureTitle);
  for (const size of TITLE_SIZES) {
    const candidate = wrapWords(title, maxWidth, size, measureTitle);
    if (fits(candidate, size)) {
      fontSize = size;
      lines = candidate;
      break;
    }
  }
  const lineHeight = Math.round(fontSize * 1.06);
  const badgeBlock = badge ? BADGE_HEIGHT + BADGE_GAP : 0;
  const blockHeight = badgeBlock + lines.length * lineHeight;
  const top =
    position === "bottom"
      ? THUMBNAIL_HEIGHT - 64 - blockHeight
      : Math.round((THUMBNAIL_HEIGHT - blockHeight) / 2);
  const align = position === "left" ? "left" : "center";
  const x = align === "left" ? MARGIN : THUMBNAIL_WIDTH / 2;

  const badgeWidth = badge
    ? Math.round(measureBadge(badge, BADGE_FONT) + 2 * BADGE_PADDING_X)
    : 0;
  return {
    fontSize,
    lineHeight,
    align,
    lines: lines.map((text, index) => ({
      text,
      x,
      // Η γραμμή βάσης: ~0,8 του μεγέθους κάτω από την κορυφή της γραμμής.
      y: Math.round(top + badgeBlock + index * lineHeight + fontSize * 0.82),
    })),
    badge: badge
      ? {
          text: badge,
          x: align === "left" ? MARGIN : Math.round(x - badgeWidth / 2),
          y: top,
          width: badgeWidth,
          height: BADGE_HEIGHT,
          fontSize: BADGE_FONT,
        }
      : null,
    overflows: !fits(lines, fontSize),
  };
}

/**
 * Σκοτείνιασμα (στο χρώμα φόντου του καναλιού) από την πλευρά του κειμένου προς την εικόνα.
 * strength 0..1 είναι η αδιαφάνεια στο πιο σκούρο σημείο.
 */
export function getThumbnailGradient(
  position: ThumbnailTextPosition,
  strength: number,
): {
  from: [number, number];
  to: [number, number];
  stops: [offset: number, alpha: number][];
} {
  const a = Math.min(1, Math.max(0, strength));
  if (position === "left") {
    return { from: [0, 0], to: [THUMBNAIL_WIDTH * 0.8, 0], stops: [[0, a], [0.55, a * 0.65], [1, 0]] };
  }
  if (position === "bottom") {
    return { from: [0, THUMBNAIL_HEIGHT], to: [0, THUMBNAIL_HEIGHT * 0.3], stops: [[0, a], [0.5, a * 0.6], [1, 0]] };
  }
  // Κέντρο: ομοιόμορφο σκοτείνιασμα, λίγο πιο έντονο στη μέση όπου είναι ο τίτλος.
  return { from: [0, 0], to: [0, THUMBNAIL_HEIGHT], stops: [[0, a * 0.55], [0.5, a * 0.8], [1, a * 0.55]] };
}

/** Χρώματα από το preset: τίτλος που διαβάζεται πάνω στο σκοτείνιασμα, badge στο χρώμα έμφασης. */
export function getThumbnailColors(theme: ChannelTheme) {
  return {
    overlay: theme.backgroundColor,
    title: mostReadable(theme.backgroundColor, [theme.primaryColor, "#FFFFFF", "#000000"]),
    outline: theme.backgroundColor,
    badgeBackground: theme.accentColor,
    badgeText: mostReadable(theme.accentColor, [
      theme.backgroundColor,
      theme.primaryColor,
      "#000000",
      "#FFFFFF",
    ]),
  };
}

/** "#RRGGBB" + αδιαφάνεια 0..1 -> rgba(), για το canvas. */
export function hexWithAlpha(hex: string, alpha: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${Math.min(1, Math.max(0, alpha)).toFixed(3)})`;
}
