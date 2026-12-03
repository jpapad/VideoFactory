import type { TtsProvider } from "../../types/episode";

export interface SynthesizedSpeech {
  data: Uint8Array;
  extension: "mp3" | "wav";
  durationInSeconds: number;
  provider: TtsProvider;
}
