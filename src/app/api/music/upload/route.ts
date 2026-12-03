import {
  assertLocalRequest,
  errorResponse,
  UserFacingError,
} from "@/server/http";
import { deleteMusicFile, saveUploadedMusic } from "@/server/music";
import { isPresetMusicUrl } from "@/server/music-presets";

/** POST multipart { file } -> { url, name, durationInSeconds } */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) {
      throw new UserFacingError(
        "Το αίτημα πρέπει να περιέχει ένα αρχείο στο πεδίο file.",
      );
    }
    return Response.json(await saveUploadedMusic(file), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

/** DELETE /api/music/upload?url=/music/... : σβήνει ένα ανεβασμένο κομμάτι από τον δίσκο. */
export async function DELETE(request: Request) {
  try {
    assertLocalRequest(request);
    const url = new URL(request.url).searchParams.get("url") ?? "";
    // Τα έτοιμα κομμάτια ξαναχρησιμοποιούνται, οπότε μένουν στον δίσκο.
    if (!isPresetMusicUrl(url)) await deleteMusicFile(url);
    return Response.json({ deleted: url });
  } catch (error) {
    return errorResponse(error);
  }
}
