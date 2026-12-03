import { idSchema } from "@/lib/episode-schema";
import {
  assertLocalRequest,
  errorResponse,
  UserFacingError,
} from "@/server/http";
import { saveThumbnail } from "@/server/thumbnail";

/**
 * POST multipart { episodeId, file } -> 201 { thumbnailUrl }
 * Το Thumbnail Studio ζωγραφίζει την εικόνα στον browser· εδώ ελέγχεται ότι είναι JPEG
 * 1280×720 (από τα bytes, όχι από το όνομα ή το MIME) και ότι το επεισόδιο υπάρχει.
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const form = await request.formData().catch(() => null);
    const episodeId = idSchema.safeParse(form?.get("episodeId"));
    const file = form?.get("file");
    if (!episodeId.success || !(file instanceof File)) {
      throw new UserFacingError(
        "Το αίτημα πρέπει να περιέχει episodeId και ένα αρχείο στο πεδίο file.",
      );
    }
    return Response.json(await saveThumbnail(episodeId.data, file), {
      status: 201,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
