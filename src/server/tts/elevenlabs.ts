import { parseBuffer } from "music-metadata";
import { UserFacingError } from "../http";
import type { SynthesizedSpeech } from "./types";

const API_BASE = "https://api.elevenlabs.io/v1/text-to-speech";
const MODEL_ID = "eleven_multilingual_v2";
const OUTPUT_FORMAT = "mp3_44100_128";
const TIMEOUT_MS = 120_000;

export interface ElevenLabsCredentials {
  apiKey: string;
  voiceId: string;
}

/** Η φωνή του καναλιού (preset.defaultVoiceId) έχει προτεραιότητα από το ELEVENLABS_VOICE_ID. */
export function getElevenLabsCredentials(
  voiceIdOverride?: string,
): ElevenLabsCredentials | null {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  const voiceId = voiceIdOverride || process.env.ELEVENLABS_VOICE_ID?.trim();
  return apiKey && voiceId ? { apiKey, voiceId } : null;
}

function describeFailure(status: number, body: string): string {
  if (status === 401) {
    return "Το ElevenLabs απέρριψε το κλειδί ή το κλειδί δεν έχει δικαίωμα/credits για TTS. Έλεγξε το ELEVENLABS_API_KEY.";
  }
  if (status === 404) {
    return "Το ElevenLabs δεν βρήκε τη φωνή. Έλεγξε το ELEVENLABS_VOICE_ID.";
  }
  if (status === 429) {
    return "Το ElevenLabs έφτασε το όριο κλήσεων. Περίμενε λίγο και δοκίμασε ξανά.";
  }
  return `Το ElevenLabs απάντησε με σφάλμα ${status}: ${body.slice(0, 300)}`;
}

export async function synthesizeWithElevenLabs(
  text: string,
  { apiKey, voiceId }: ElevenLabsCredentials,
): Promise<SynthesizedSpeech> {
  let response: Response;
  try {
    response = await fetch(
      `${API_BASE}/${encodeURIComponent(voiceId)}?output_format=${OUTPUT_FORMAT}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "content-type": "application/json",
          accept: "audio/mpeg",
        },
        body: JSON.stringify({ text, model_id: MODEL_ID }),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
  } catch (error) {
    throw new UserFacingError(
      "Δεν ήταν δυνατή η σύνδεση με το ElevenLabs.",
      502,
      {
        cause: error,
      },
    );
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new UserFacingError(describeFailure(response.status, body), 502);
  }

  const data = new Uint8Array(await response.arrayBuffer());
  // duration: true μετρά όλα τα MP3 frames, άρα δίνει ακριβή διάρκεια και χωρίς ffprobe.
  const { format } = await parseBuffer(
    data,
    { mimeType: "audio/mpeg" },
    { duration: true },
  );
  if (!format.duration) {
    throw new UserFacingError(
      "Το ElevenLabs επέστρεψε μη αναγνώσιμο MP3.",
      502,
    );
  }
  return {
    data,
    extension: "mp3",
    durationInSeconds: format.duration,
    provider: "elevenlabs",
  };
}
