import { assertLocalRequest, errorResponse } from "@/server/http";
import { listVoices } from "@/server/tts/voices";

/**
 * GET -> { voices: [{ id, name, description, gender, source }], source, hasElevenLabs,
 * hasDefaultVoice, notice? }. Δεν αποτυγχάνει ποτέ λόγω ElevenLabs: τότε δίνει τη λίστα της εφαρμογής.
 */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    return Response.json(await listVoices());
  } catch (error) {
    return errorResponse(error);
  }
}
