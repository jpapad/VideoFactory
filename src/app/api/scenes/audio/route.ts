import { z } from "zod";
import { idSchema, MAX_TEXT_LENGTH } from "@/lib/episode-schema";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
} from "@/server/http";
import { voiceIdSchema } from "@/lib/voices";
import { createSceneAudio } from "@/server/tts";

const bodySchema = z.object({
  sceneId: idSchema,
  ttsText: z
    .string()
    .trim()
    .min(1, "Το κείμενο εκφώνησης είναι κενό")
    .max(MAX_TEXT_LENGTH),
  /**
   * Η φωνή ElevenLabs (σκηνή > επεισόδιο > κανάλι, βλ. lib/voices.ts). Αν λείπει,
   * ELEVENLABS_VOICE_ID.
   */
  voiceId: voiceIdSchema.optional(),
  /**
   * Regenerate: ξαναφτιάχνει τον ήχο ακόμη κι αν η σκηνή έχει ήδη ενημερωμένο αρχείο. Ο server
   * δεν κρατά cache, οπότε κάθε κλήση γράφει νέο αρχείο με νέο ?v=· το force επιστρέφεται για
   * να το ξέρει ο client (π.χ. στο «Επαναδημιουργία ήχου σε όλες τις σκηνές»).
   */
  force: z.boolean().default(false),
});

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const { sceneId, ttsText, voiceId, force } = await parseJsonBody(
      request,
      bodySchema,
    );
    return Response.json({
      ...(await createSceneAudio(sceneId, ttsText, voiceId)),
      force,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
