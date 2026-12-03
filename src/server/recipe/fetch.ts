import { randomBytes } from "node:crypto";
import { withPromptText, type FetchedRecipe } from "../../lib/recipe";
import { UserFacingError } from "../http";
import { detectImageType } from "../images";
import { saveMedia } from "../media-store";
import { fetchPublicUrl, type PublicFetchOptions } from "../net/public-fetch";
import { decodeHtml, parseRecipeHtml } from "./parse";

export const MAX_RECIPE_HTML_BYTES = 2 * 1024 * 1024;
export const MAX_RECIPE_IMAGE_BYTES = 10 * 1024 * 1024;

/** Ρυθμίσεις που περνούν μόνο τα tests (π.χ. τοπικός server αντί για internet). */
export type NetworkOverrides = Pick<
  PublicFetchOptions,
  "isBlockedAddress" | "resolve" | "timeoutMs"
>;

const isHtml = (type: string) => /^\s*(text\/html|application\/xhtml\+xml)\b/i.test(type) || type.trim() === "";
const isImage = (type: string) =>
  /^\s*(image\/|application\/octet-stream\b|binary\/octet-stream\b)/i.test(type);

/** Κατεβάζει τη σελίδα (έως 2 MB, 8 δευτ.) και βγάζει τη συνταγή της. */
export async function fetchRecipeFromUrl(
  url: string,
  signal: AbortSignal,
  overrides: NetworkOverrides = {},
): Promise<FetchedRecipe> {
  const page = await fetchPublicUrl(url, {
    ...overrides,
    signal,
    maxBytes: MAX_RECIPE_HTML_BYTES,
    tooLargeMessage: "Η σελίδα ξεπερνά τα 2 MB.",
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
    isAcceptedType: isHtml,
    wrongTypeMessage: "Η διεύθυνση δεν είναι ιστοσελίδα (HTML).",
  });
  const recipe = parseRecipeHtml(decodeHtml(page.body, page.contentType), page.url);
  if (!recipe) {
    throw new UserFacingError(
      "Δεν βρέθηκε συνταγή ή κείμενο άρθρου σε αυτή τη σελίδα. Γράψε την ιδέα με το χέρι.",
      422,
    );
  }
  return withPromptText(recipe);
}

/**
 * «Χρήση φωτογραφίας άρθρου»: κατεβάζει την εικόνα με τους ίδιους ελέγχους SSRF, δέχεται μόνο
 * PNG/JPG/WebP (από τα bytes, όχι από το MIME) έως 10 MB, και τη γράφει με τυχαίο όνομα.
 */
export async function downloadRecipeImage(
  url: string,
  signal: AbortSignal,
  overrides: NetworkOverrides = {},
): Promise<string> {
  const image = await fetchPublicUrl(url, {
    ...overrides,
    signal,
    maxBytes: MAX_RECIPE_IMAGE_BYTES,
    tooLargeMessage: "Η φωτογραφία ξεπερνά τα 10 MB.",
    // Χωρίς AVIF/GIF στο Accept, ώστε τα CDN να στέλνουν μορφή που δέχεται το Remotion.
    accept: "image/webp,image/png,image/jpeg;q=0.9",
    isAcceptedType: isImage,
    wrongTypeMessage: "Η διεύθυνση της φωτογραφίας δεν είναι εικόνα.",
  });
  if (image.body.byteLength === 0) {
    throw new UserFacingError("Η φωτογραφία είναι κενή.", 502);
  }
  const extension = detectImageType(image.body);
  if (!extension) {
    throw new UserFacingError(
      "Η φωτογραφία δεν είναι PNG, JPG ή WebP. Κατέβασέ την και ανέβασέ την με το χέρι σε άλλη μορφή.",
      415,
    );
  }
  return saveMedia({
    folder: "assets",
    id: `recipe-${randomBytes(8).toString("hex")}`,
    extension,
    otherExtensions: [],
    data: image.body,
  });
}
