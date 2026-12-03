import { THUMBNAIL_HEIGHT, THUMBNAIL_WIDTH } from "../lib/thumbnail";
import { requireEpisode, setEpisodeThumbnail, thumbnailFileBase } from "./episodes-store";
import { UserFacingError } from "./http";
import { saveMedia } from "./media-store";

export const MAX_THUMBNAIL_BYTES = 4 * 1024 * 1024;

/**
 * Οι διαστάσεις ενός JPEG από το SOF marker, χωρίς αποκωδικοποίηση. null αν τα bytes δεν είναι
 * έγκυρο JPEG (λάθος magic bytes, κομμένο αρχείο, χωρίς SOF).
 */
export function readJpegSize(
  data: Uint8Array,
): { width: number; height: number } | null {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) {
    return null;
  }
  let offset = 2;
  while (offset + 4 <= data.length) {
    if (data[offset] !== 0xff) return null;
    const marker = data[offset + 1];
    // Γέμισμα (0xFF 0xFF...) και markers χωρίς μήκος.
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      offset += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = (data[offset + 2] << 8) | data[offset + 3];
    if (length < 2 || offset + 2 + length > data.length) return null;
    // SOF0–SOF15, εκτός από DHT (C4), JPG (C8) και DAC (CC).
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      if (length < 7) return null;
      return {
        height: (data[offset + 5] << 8) | data[offset + 6],
        width: (data[offset + 7] << 8) | data[offset + 8],
      };
    }
    offset += 2 + length;
  }
  return null;
}

/** Αποθηκεύει το thumbnail ως public/assets/thumbnail-<id>.jpg και το γράφει στο επεισόδιο. */
export async function saveThumbnail(
  episodeId: string,
  file: File,
): Promise<{ thumbnailUrl: string }> {
  await requireEpisode(episodeId);
  if (file.size === 0) throw new UserFacingError("Το αρχείο είναι κενό.");
  if (file.size > MAX_THUMBNAIL_BYTES) {
    throw new UserFacingError("Το thumbnail ξεπερνά τα 4 MB.", 413);
  }
  const data = Buffer.from(await file.arrayBuffer());
  const size = readJpegSize(data);
  if (!size) {
    throw new UserFacingError("Το thumbnail πρέπει να είναι εικόνα JPEG.", 415);
  }
  if (size.width !== THUMBNAIL_WIDTH || size.height !== THUMBNAIL_HEIGHT) {
    throw new UserFacingError(
      `Το thumbnail πρέπει να είναι ${THUMBNAIL_WIDTH}×${THUMBNAIL_HEIGHT} (είναι ${size.width}×${size.height}).`,
      422,
    );
  }
  const url = await saveMedia({
    folder: "assets",
    id: thumbnailFileBase(episodeId),
    extension: "jpg",
    otherExtensions: ["jpg"],
    data,
  });
  const episode = await setEpisodeThumbnail(episodeId, url);
  return { thumbnailUrl: episode.thumbnailUrl ?? url };
}
