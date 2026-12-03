import { idSchema } from "@/lib/episode-schema";
import {
  assertLocalRequest,
  errorResponse,
  UserFacingError,
} from "@/server/http";
import { saveSceneImage } from "@/server/images";

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const form = await request.formData().catch(() => null);
    const sceneId = idSchema.safeParse(form?.get("sceneId"));
    const file = form?.get("file");
    if (!sceneId.success || !(file instanceof File)) {
      throw new UserFacingError(
        "Το αίτημα πρέπει να περιέχει sceneId και ένα αρχείο στο πεδίο file.",
      );
    }
    return Response.json({
      imageUrl: await saveSceneImage(sceneId.data, file),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
