import { UserFacingError } from "./http";
import { saveMedia } from "./media-store";

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
export const IMAGE_EXTENSIONS = ["png", "jpg", "webp"] as const;
type ImageExtension = (typeof IMAGE_EXTENSIONS)[number];

/** Ο τύπος κρίνεται από τα bytes του αρχείου, όχι από το όνομα ή το MIME που δηλώνει. */
export function detectImageType(data: Buffer): ImageExtension | null {
  if (data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a") return "png";
  if (data.subarray(0, 3).toString("hex") === "ffd8ff") return "jpg";
  if (
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

export async function saveSceneImage(
  sceneId: string,
  file: File,
): Promise<string> {
  if (file.size === 0) throw new UserFacingError("Το αρχείο είναι κενό.");
  if (file.size > MAX_IMAGE_BYTES) {
    throw new UserFacingError("Η εικόνα ξεπερνά τα 25 MB.", 413);
  }
  const data = Buffer.from(await file.arrayBuffer());
  const extension = detectImageType(data);
  if (!extension) {
    throw new UserFacingError(
      "Επιτρέπονται μόνο εικόνες PNG, JPG ή WebP.",
      415,
    );
  }
  return saveMedia({
    folder: "assets",
    id: sceneId,
    extension,
    otherExtensions: IMAGE_EXTENSIONS,
    data,
  });
}
