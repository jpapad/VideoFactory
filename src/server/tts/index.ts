import { saveMedia } from "../media-store";
import type { TtsProvider } from "../../types/episode";
import {
  getElevenLabsCredentials,
  synthesizeWithElevenLabs,
} from "./elevenlabs";
import { synthesizePlaceholder } from "./placeholder";

export interface SceneAudio {
  /** Με ?v=<χρόνος>: κάθε νέα εγγραφή έχει άλλο URL, ώστε browser και Player να μην παίζουν τον παλιό. */
  audioUrl: string;
  durationInSeconds: number;
  provider: TtsProvider;
  /** Η φωνή που ζητήθηκε ("" = ELEVENLABS_VOICE_ID ή δοκιμαστικός τόνος). */
  voiceId: string;
}

export async function createSceneAudio(
  sceneId: string,
  ttsText: string,
  voiceId?: string,
): Promise<SceneAudio> {
  const credentials = getElevenLabsCredentials(voiceId);
  const speech = credentials
    ? await synthesizeWithElevenLabs(ttsText, credentials)
    : synthesizePlaceholder(ttsText);

  const audioUrl = await saveMedia({
    folder: "audio",
    id: sceneId,
    extension: speech.extension,
    otherExtensions: ["mp3", "wav"],
    data: speech.data,
  });
  return {
    audioUrl,
    durationInSeconds: speech.durationInSeconds,
    provider: speech.provider,
    voiceId: credentials && voiceId ? voiceId : "",
  };
}
