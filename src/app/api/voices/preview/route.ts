import { z } from "zod";
import { voiceIdSchema } from "@/lib/voices";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
} from "@/server/http";
import { getVoicePreview } from "@/server/tts/preview";

const bodySchema = z.object({
  /** Η φωνή για ακρόαση· αν λείπει, ELEVENLABS_VOICE_ID. Το κείμενο είναι πάντα το ίδιο δείγμα. */
  voiceId: voiceIdSchema.optional(),
});

/**
 * POST { voiceId? } -> ο ήχος του ελληνικού δείγματος (audio/mpeg ή audio/wav), με headers
 * x-tts-provider και x-preview-cache (hit | miss). Δεν γράφεται αρχείο στο public/.
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const { voiceId } = await parseJsonBody(request, bodySchema);
    const { speech, cached } = await getVoicePreview(voiceId);
    return new Response(new Uint8Array(speech.data), {
      headers: {
        "content-type": speech.extension === "mp3" ? "audio/mpeg" : "audio/wav",
        "cache-control": "no-store",
        "x-tts-provider": speech.provider,
        "x-preview-cache": cached ? "hit" : "miss",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
