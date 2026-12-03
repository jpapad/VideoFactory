import { fileResponse } from "@/server/file-response";
import { isMediaFolder, mediaPath } from "@/server/paths";

/**
 * Το `next start` σερβίρει μόνο όσα υπήρχαν στο public/ την ώρα του build. Ήχος, εικόνες
 * και exports δημιουργούνται μετά, οπότε το next.config στέλνει εδώ ό,τι δεν βρέθηκε.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/media/[folder]/[file]">,
) {
  const { folder, file } = await params;
  return fileResponse(
    request,
    isMediaFolder(folder) ? mediaPath(folder, file) : null,
  );
}
