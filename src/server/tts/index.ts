import { saveMedia } from "../media-store";
import type { TtsProvider } from "../../types/episode";
import {
  getElevenLabsCredentials,
  synthesizeWithElevenLabs,
} from "./elevenlabs";
import { synthesizePlaceholder } from "./placeholder";

export interface SceneAudio {
  audioUrl: string;
  durationInSeconds: number;
  provider: TtsProvider;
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
  };
}
