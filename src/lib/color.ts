/** Λόγος αντίθεσης WCAG ανάμεσα σε δύο χρώματα #RRGGBB (1 έως 21). */
export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
      return channel <= 0.03928
        ? channel / 12.92
        : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** Από τα υποψήφια χρώματα, αυτό που διαβάζεται καλύτερα πάνω στο background. */
export function mostReadable(
  background: string,
  candidates: readonly string[],
): string {
  return [...candidates].sort(
    (x, y) => contrastRatio(y, background) - contrastRatio(x, background),
  )[0];
}

/** Σκούρο χρώμα: λευκό κείμενο διαβάζεται καλύτερα πάνω του από μαύρο. */
export function isDarkColor(hex: string): boolean {
  return contrastRatio(hex, "#FFFFFF") > contrastRatio(hex, "#000000");
}
