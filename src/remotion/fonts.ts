import "@fontsource-variable/manrope";
import "@fontsource-variable/noto-sans";
import "@fontsource-variable/noto-serif";
import "@fontsource-variable/noto-serif-display";
import "@fontsource-variable/playfair-display";
import { useEffect, useState } from "react";
import { useDelayRender } from "remotion";
import type { ChannelTheme, ThemeFont } from "../types/episode";

/**
 * Οι γραμματοσειρές είναι τα Google Fonts σε τοπικά woff2 (Fontsource), ώστε το
 * preview και το render να δουλεύουν offline.
 *
 * Το Playfair Display ΔΕΝ έχει ελληνικά. Κάθε χαρακτήρας που του λείπει έρχεται από
 * το Noto Serif Display (ίδιο ύφος Didone, με greek + greek-ext). Ομοίως το Manrope
 * δεν έχει πολυτονικό, οπότε εκεί συμπληρώνει το Noto Sans.
 */
const FONT_FAMILIES: Record<ThemeFont, readonly string[]> = {
  "Playfair Display": [
    "Playfair Display Variable",
    "Noto Serif Display Variable",
  ],
  "Noto Serif Display": ["Noto Serif Display Variable"],
  "Noto Sans": ["Noto Sans Variable"],
  Manrope: ["Manrope Variable", "Noto Sans Variable"],
  // Serif για κείμενο σώματος (όχι Didone): η κάρτα χαρτιού «paper-note-top».
  "Noto Serif": ["Noto Serif Variable"],
};

const GENERIC_FALLBACK: Record<ThemeFont, string> = {
  "Playfair Display": "serif",
  "Noto Serif Display": "serif",
  "Noto Sans": "sans-serif",
  Manrope: "sans-serif",
  "Noto Serif": "Georgia, serif",
};

export const THEME_FONTS = Object.keys(FONT_FAMILIES) as ThemeFont[];

export function getFontStack(font: ThemeFont): string {
  const families = FONT_FAMILIES[font].map((family) => `"${family}"`);
  return [...families, GENERIC_FALLBACK[font]].join(", ");
}

/** Η γραμματοσειρά τίτλων και overlays του θέματος. */
export function getTitleFont(theme: ChannelTheme): ThemeFont {
  return theme.titleFontFamily ?? theme.fontFamily;
}

/** Κρατά το render μέχρι να φορτωθούν τα subsets που χρειάζεται το συγκεκριμένο κείμενο. */
export function useFontsReady(
  fonts: readonly ThemeFont[],
  sampleText: string,
): void {
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const [handle] = useState(() => delayRender("Φόρτωση γραμματοσειρών"));
  const families = [...new Set(fonts.flatMap((font) => FONT_FAMILIES[font]))];
  const key = families.join("|");

  useEffect(() => {
    Promise.all(
      key
        .split("|")
        .map((family) =>
          document.fonts.load(`700 40px "${family}"`, sampleText || "Αα"),
        ),
    )
      .then(() => continueRender(handle))
      .catch((error: unknown) => cancelRender(error));
  }, [key, sampleText, handle, continueRender, cancelRender]);
}
