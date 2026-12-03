import { z } from "zod";
import { idSchema, MAX_TEXT_LENGTH } from "@/lib/episode-schema";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
} from "@/server/http";
import { createSceneAudio } from "@/server/tts";

const bodySchema = z.object({
  sceneId: idSchema,
  ttsText: z
    .string()
    .trim()
    .min(1, "Το κείμενο εκφώνησης είναι κενό")
    .max(MAX_TEXT_LENGTH),
  /** Η φωνή ElevenLabs του καναλιού· αν λείπει, ELEVENLABS_VOICE_ID. */
  voiceId: z
    .string()
    .regex(/^[A-Za-z0-9]{1,64}$/, "Μη έγκυρο voice ID")
    .optional(),
});

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const { sceneId, ttsText, voiceId } = await parseJsonBody(
      request,
      bodySchema,
    );
    return Response.json(await createSceneAudio(sceneId, ttsText, voiceId));
  } catch (error) {
    return errorResponse(error);
  }
}
