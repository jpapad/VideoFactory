import { getRemotionEnvironment, staticFile } from "remotion";

/**
 * Στο Player το "/audio/x.mp3" σερβίρεται από το Next. Στο render ο server έχει ήδη
 * βάλει απόλυτα URLs. Μόνο το Remotion Studio θέλει staticFile().
 */
export function resolveMediaSrc(url: string): string {
  if (url.startsWith("/") && getRemotionEnvironment().isStudio) {
    return staticFile(url.slice(1).split("?")[0]);
  }
  return url;
}
