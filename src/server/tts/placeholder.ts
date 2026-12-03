import { encodeWavMono16 } from "../audio/wav";
import type { SynthesizedSpeech } from "./types";

const WORDS_PER_SECOND = 2.5;
const MIN_SECONDS = 1;
const SAMPLE_RATE = 44_100;

const TONE_HZ = 196;
const TONE_AMPLITUDE = 0.09;
const TONE_SECONDS = 0.16;

export function countWords(text: string): number {
  // Οι παύσεις <break time="0.6s" /> του ElevenLabs δεν είναι λέξεις.
  return text
    .replace(/<[^>]*>/g, " ")
    .split(/\s+/u)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

/**
 * Δωρεάν αντικαταστάτης του TTS: ένα έγκυρο WAV (PCM 16-bit mono) με έναν απαλό τόνο
 * ανά λέξη, ώστε να ακούγεται ο ρυθμός και να ελέγχεται ο συγχρονισμός.
 */
export function synthesizePlaceholder(text: string): SynthesizedSpeech {
  const words = countWords(text);
  const seconds = Math.max(MIN_SECONDS, words / WORDS_PER_SECOND);
  const samples = new Float32Array(Math.round(seconds * SAMPLE_RATE));

  const toneSamples = Math.round(TONE_SECONDS * SAMPLE_RATE);
  for (let word = 0; word < words; word++) {
    const start = Math.round((word / WORDS_PER_SECOND) * SAMPLE_RATE);
    for (let i = 0; i < toneSamples && start + i < samples.length; i++) {
      const envelope = Math.sin((Math.PI * i) / toneSamples) ** 2;
      const wave = Math.sin((2 * Math.PI * TONE_HZ * i) / SAMPLE_RATE);
      samples[start + i] = wave * envelope * TONE_AMPLITUDE;
    }
  }

  return {
    data: encodeWavMono16(samples, SAMPLE_RATE),
    extension: "wav",
    durationInSeconds: samples.length / SAMPLE_RATE,
    provider: "placeholder",
  };
}
