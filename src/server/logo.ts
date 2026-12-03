import { randomBytes } from "node:crypto";
import { access, rm } from "node:fs/promises";
import { LOGO_URL_PATTERN } from "../lib/episode-look";
import type { ChannelPreset } from "../types/episode";
import { UserFacingError } from "./http";
import { detectImageType } from "./images";
import { saveMedia } from "./media-store";
import { mediaUrlToPath } from "./paths";

/**
 * Λογότυπο καναλιού (Milestone 6): PNG, WebP ή SVG, έως 2 MB, με τύπο από τα bytes και τυχαίο
 * όνομα (/assets/logo-<16 hex>.<ext>).
 */
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
export type LogoExtension = "png" | "webp" | "svg";

/** Αριθμητικά entities (&#106; &#x6A;), ώστε το «&#106;avascript:» να μην ξεφεύγει από τον έλεγχο. */
function decodeNumericEntities(text: string): string {
  return text.replace(/&#(x[0-9a-f]+|\d+);?/gi, (match, body: string) => {
    const code =
      body[0] === "x" || body[0] === "X"
        ? Number.parseInt(body.slice(1), 16)
        : Number.parseInt(body, 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : match;
  });
}

/** Ό,τι κάνει ένα SVG επικίνδυνο όταν ανοίξει ως σελίδα: κώδικας, εξωτερικά αρχεία, XML entities. */
const SVG_FORBIDDEN: [RegExp, string][] = [
  [/<!DOCTYPE|<!ENTITY/i, "DOCTYPE ή ENTITY"],
  [/<script\b/i, "<script>"],
  [/<foreignObject\b/i, "<foreignObject>"],
  [/<(?:iframe|embed|object|audio|video|canvas|handler|listener)\b/i, "ενσωματωμένο περιεχόμενο"],
  [/[\s"'/]on[a-z]+\s*=/i, "event handler (onload, onclick…)"],
  [/j\s*a\s*v\s*a\s*s\s*c\s*r\s*i\s*p\s*t\s*:/i, "javascript:"],
  [/v\s*b\s*s\s*c\s*r\s*i\s*p\s*t\s*:/i, "vbscript:"],
  [/@import/i, "@import"],
  [/attributeName\s*=\s*["']?\s*(?:xlink:)?href/i, "animation του href"],
  // Μόνο εσωτερικές αναφορές (#id) ή ενσωματωμένες εικόνες, ποτέ εξωτερικά URL.
  [
    // Το lookahead αποκλείει και κενό/εισαγωγικό, ώστε το backtracking του «["']?» να μην
    // απορρίπτει το ακίνδυνο href="#a".
    /(?:xlink:)?href\s*=\s*["']?\s*(?![\s"'#]|data:image\/(?:png|jpe?g|webp|gif);)/i,
    "εξωτερικός σύνδεσμος (href)",
  ],
  [/url\(\s*["']?\s*(?![\s"'#]|data:image\/(?:png|jpe?g|webp|gif);)/i, "εξωτερικό url()"],
];

/** null αν το SVG είναι ασφαλές λογότυπο· αλλιώς ο λόγος που απορρίπτεται. */
export function checkSvgLogo(data: Buffer): string | null {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    return "δεν είναι κείμενο UTF-8";
  }
  const body = text
    .replace(/^﻿/, "")
    .replace(/^\s*<\?xml[\s\S]*?\?>/i, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .trimStart();
  if (!/^<svg[\s>]/i.test(body) || !/<\/svg\s*>\s*$/i.test(body.trimEnd())) {
    return "δεν είναι αρχείο SVG";
  }
  const decoded = decodeNumericEntities(body);
  for (const [pattern, reason] of SVG_FORBIDDEN) {
    if (pattern.test(body) || pattern.test(decoded)) return `περιέχει ${reason}`;
  }
  return null;
}

/** Ο τύπος από τα bytes: PNG ή WebP από την υπογραφή τους, SVG από το περιεχόμενο. */
export function detectLogoType(data: Buffer): LogoExtension | null {
  const image = detectImageType(data);
  if (image === "png" || image === "webp") return image;
  if (image === "jpg") return null;
  const head = data.subarray(0, 512).toString("utf8").replace(/^﻿/, "").trimStart();
  return /^(?:<\?xml|<svg[\s>]|<!--)/i.test(head) ? "svg" : null;
}

export async function saveLogo(file: File): Promise<string> {
  if (file.size === 0) throw new UserFacingError("Το αρχείο είναι κενό.");
  if (file.size > MAX_LOGO_BYTES) {
    throw new UserFacingError("Το λογότυπο ξεπερνά τα 2 MB.", 413);
  }
  const data = Buffer.from(await file.arrayBuffer());
  const extension = detectLogoType(data);
  if (!extension) {
    throw new UserFacingError(
      "Το λογότυπο πρέπει να είναι PNG, WebP ή SVG (ιδανικά με διάφανο φόντο).",
      415,
    );
  }
  if (extension === "svg") {
    const problem = checkSvgLogo(data);
    if (problem) {
      throw new UserFacingError(
        `Το SVG απορρίφθηκε: ${problem}. Εξήγαγέ το ξανά ως απλό SVG ή ως PNG.`,
        415,
      );
    }
  }
  return saveMedia({
    folder: "assets",
    id: `logo-${randomBytes(8).toString("hex")}`,
    extension,
    otherExtensions: [],
    data,
  });
}

/** Σβήνει ένα λογότυπο που δεν το χρησιμοποιεί πια κανένα preset. Μόνο αρχεία /assets/logo-… */
export async function removeUnusedLogo(
  url: string | undefined,
  presets: readonly ChannelPreset[],
): Promise<boolean> {
  if (!url || !LOGO_URL_PATTERN.test(url)) return false;
  const file = url.split("?")[0];
  if (presets.some((preset) => preset.logoUrl?.split("?")[0] === file)) return false;
  const filePath = mediaUrlToPath(url);
  if (!filePath) return false;
  await rm(filePath, { force: true });
  return true;
}

/**
 * Για το render: απόλυτο URL λογοτύπου. Αν το αρχείο λείπει, το βίντεο βγαίνει χωρίς λογότυπο
 * αντί να αποτύχει.
 */
export async function withRenderableLogo(
  preset: ChannelPreset,
  origin: string,
): Promise<ChannelPreset> {
  if (!preset.logoUrl) return preset;
  const filePath = mediaUrlToPath(preset.logoUrl);
  const exists =
    filePath !== null &&
    (await access(filePath).then(
      () => true,
      () => false,
    ));
  if (!exists) {
    console.warn(`Λείπει το λογότυπο ${preset.logoUrl}· το render συνεχίζει χωρίς αυτό.`);
    return { ...preset, logoUrl: undefined };
  }
  return { ...preset, logoUrl: origin + preset.logoUrl };
}
