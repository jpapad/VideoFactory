import { fileResponse } from "@/server/file-response";
import { assertLocalRequest, errorResponse } from "@/server/http";
import { resolveLibraryFile } from "@/server/music-pool";

/** GET ?category=history&file=epic.mp3 : προακρόαση κομματιού της τοπικής βιβλιοθήκης. */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    const params = new URL(request.url).searchParams;
    return fileResponse(
      request,
      resolveLibraryFile(
        params.get("category") ?? "",
        params.get("file") ?? "",
      ),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
