// Θέματα καρτών (cardTheme) και κάρτα Outro ανά κανάλι. Χωρίς Remotion: το χρησιμοποιούν server,
// UI, σύνθεση και tests.
import { getBuiltInPreset } from "../presets";
import type {
  CardThemeId,
  ChannelPreset,
  ChannelTheme,
  Episode,
  OutroConfig,
} from "../types/episode";
import { contrastRatio, mostReadable } from "./color";

export const CARD_THEME_IDS = [
  "dark-glass",
  "paper-parchment",
  "high-contrast-alert",
  "clean-light",
] as const satisfies readonly CardThemeId[];

export const DEFAULT_CARD_THEME: CardThemeId = "dark-glass";

export const CARD_THEME_INFO: Record<CardThemeId, { name: string; description: string }> = {
  "dark-glass": {
    name: "Σκούρο γυαλί",
    description: "Ημιδιαφανής σκούρα κάρτα με το χρώμα έμφασης του καναλιού",
  },
  "paper-parchment": {
    name: "Χαρτί",
    description: "Υπόλευκο χαρτί, κόκκινη γραμμή, serif μελάνι· ταιριάζει με τη Χάρτινη σημείωση",
  },
  "high-contrast-alert": {
    name: "Υψηλή αντίθεση",
    description: "Ανθρακί με κίτρινο badge και καθαρή sans-serif, για μέγιστη αναγνωσιμότητα",
  },
  "clean-light": {
    name: "Καθαρό φωτεινό",
    description: "Λευκό/κρεμ με σκούρο κείμενο και απαλή σκιά",
  },
};

export const MAX_OUTRO_TITLE = 80;
export const MAX_OUTRO_SUBTITLE = 120;

/** Η γραμματοσειρά των καρτών: του καναλιού, ή σταθερή serif / sans του θέματος. */
export type CardFontKind = "theme" | "serif" | "sans";

/**
 * Τα χρώματα μιας κάρτας. Όλα τα χρώματα είναι #RRGGBB (εκτός από panel/panelSoft/ring/shadow),
 * ώστε να δέχονται κανάλι alpha (`${accent}80`).
 */
export interface CardPalette {
  id: CardThemeId;
  /** Φόντο κάρτας (με διαφάνεια όπου χρειάζεται). */
  panel: string;
  /** Πιο διάφανο φόντο, για μικρά pills (π.χ. «Επόμενο»). */
  panelSoft: string;
  /** Το συμπαγές χρώμα του φόντου: για ελέγχους αντίθεσης και τον δίσκο των αρχικών. */
  panelBase: string;
  /** Το χρώμα του φόντου πλήρους οθόνης (intro, outro) χωρίς alpha. */
  backdrop: string;
  text: string;
  accent: string;
  badgeBg: string;
  badgeText: string;
  font: CardFontKind;
  /** Φωτεινό θέμα: χωρίς σκούρες σκιές κειμένου. */
  light: boolean;
  /** Λεπτό περίγραμμα (inset), αν το θέμα έχει. */
  ring?: string;
  /** Σκιά της κάρτας, αν το θέμα την αλλάζει. */
  shadow?: string;
}

/**
 * Η παλέτα ενός θέματος. Το "dark-glass" βγαίνει ακριβώς από τους τύπους που χρησιμοποιούσαν
 * πάντα οι κάρτες, ώστε τα υπάρχοντα κανάλια να φαίνονται όπως πριν.
 */
export function getCardPalette(
  id: CardThemeId,
  theme: ChannelTheme,
): CardPalette {
  if (id === "paper-parchment") {
    return {
      id,
      panel: "#F4EFE6",
      panelSoft: "#F4EFE6E6",
      panelBase: "#F4EFE6",
      backdrop: "#F4EFE6",
      text: "#1C1917",
      accent: "#C4302B",
      badgeBg: "#1C1917",
      badgeText: "#F4EFE6",
      font: "serif",
      light: true,
      ring: "rgba(28,25,23,0.16)",
      shadow: "0 10px 28px rgba(0,0,0,0.32)",
    };
  }
  if (id === "high-contrast-alert") {
    return {
      id,
      panel: "#111827F2",
      panelSoft: "#111827E6",
      panelBase: "#111827",
      backdrop: "#111827",
      text: "#FFFFFF",
      accent: "#FACC15",
      badgeBg: "#FACC15",
      badgeText: "#111827",
      font: "sans",
      light: false,
      ring: "rgba(250,204,21,0.55)",
      shadow: "0 10px 32px rgba(0,0,0,0.45)",
    };
  }
  if (id === "clean-light") {
    // Το χρώμα του καναλιού μόνο αν διαβάζεται πάνω στο λευκό· αλλιώς ένα σκούρο πορτοκαλί.
    const accent =
      contrastRatio(theme.accentColor, "#FFFFFF") >= 3 ? theme.accentColor : "#C2410C";
    return {
      id,
      panel: "#FFFFFF",
      panelSoft: "#FAF8F5F2",
      panelBase: "#FFFFFF",
      backdrop: "#FAF8F5",
      text: "#111827",
      accent,
      badgeBg: accent,
      badgeText: mostReadable(accent, ["#FFFFFF", "#111827"]),
      font: "theme",
      light: true,
      ring: "rgba(17,24,39,0.10)",
      shadow: "0 12px 32px rgba(15,23,42,0.18)",
    };
  }
  return {
    id: "dark-glass",
    panel: `${theme.backgroundColor}E6`,
    panelSoft: `${theme.backgroundColor}CC`,
    panelBase: theme.backgroundColor,
    backdrop: theme.backgroundColor,
    text: theme.primaryColor,
    accent: theme.accentColor,
    badgeBg: theme.accentColor,
    badgeText: mostReadable(theme.accentColor, [
      theme.backgroundColor,
      theme.primaryColor,
      "#000000",
      "#FFFFFF",
    ]),
    font: "theme",
    light: false,
  };
}

/** Ένα πεδίο του preset ή, για custom preset χωρίς αυτό, του έτοιμου καναλιού από το οποίο προήλθε. */
function inherited<K extends keyof ChannelPreset>(
  preset: ChannelPreset,
  key: K,
): ChannelPreset[K] | undefined {
  return (
    preset[key] ??
    (preset.basedOn ? getBuiltInPreset(preset.basedOn)?.[key] : undefined)
  );
}

export function getDefaultCardTheme(preset: ChannelPreset): CardThemeId {
  return inherited(preset, "cardTheme") ?? DEFAULT_CARD_THEME;
}

/** Το θέμα καρτών του επεισοδίου: δικό του override, αλλιώς του καναλιού. */
export function resolveCardTheme(
  episode: Pick<Episode, "cardThemeOverride">,
  preset: ChannelPreset,
): CardThemeId {
  return episode.cardThemeOverride ?? getDefaultCardTheme(preset);
}

export function getOutroConfig(preset: ChannelPreset): OutroConfig | undefined {
  return inherited(preset, "outroConfig");
}

/** Η κάρτα Outro δείχνει το λογότυπο του καναλιού (αν έχει) εκτός αν το κανάλι το απενεργοποίησε. */
export function outroShowsLogo(preset: ChannelPreset): boolean {
  return Boolean(preset.logoUrl) && getOutroConfig(preset)?.showLogo !== false;
}

/**
 * Τα κείμενα της κάρτας κλεισίματος. Τα πεδία της σκηνής έχουν προτεραιότητα· αν ο τίτλος της
 * σκηνής είναι κενός, μπαίνουν ο τίτλος και ο υπότιτλος (CTA) του Outro του καναλιού.
 */
export function getOutroTexts(
  card: { heading?: string },
  preset: ChannelPreset,
): { headline?: string; subline?: string } {
  const heading = card.heading?.trim();
  if (heading) return { headline: heading };
  const outro = getOutroConfig(preset);
  return {
    headline: outro?.title?.trim() || undefined,
    subline: outro?.subtitle?.trim() || undefined,
  };
}
