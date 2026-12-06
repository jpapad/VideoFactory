import { createPreviewCache, VOICE_PREVIEW_TEXT } from "../../lib/voices";
import {
  getElevenLabsCredentials,
  synthesizeWithElevenLabs,
} from "./elevenlabs";
import { synthesizePlaceholder } from "./placeholder";
import type { SynthesizedSpeech } from "./types";

export interface VoicePreview {
  speech: SynthesizedSpeech;
  /** true όταν ήρθε από τη μνήμη, χωρίς νέα κλήση (και χρέωση) στο ElevenLabs. */
  cached: boolean;
}

/**
 * Ανά πραγματική φωνή: ElevenLabs με τη φωνή που ζητήθηκε (ή το ELEVENLABS_VOICE_ID), ή ο
 * δοκιμαστικός τόνος χωρίς κλειδί. Το κλειδί του cache είναι η φωνή που θα μιλήσει, όχι μόνο
 * αυτή που ζητήθηκε, ώστε «default» και το ίδιο id να μοιράζονται το δείγμα.
 */
const previews = createPreviewCache<SynthesizedSpeech>(async (voiceKey) => {
  const credentials = getElevenLabsCredentials(voiceKey?.replace(/^el:/, ""));
  return credentials
    ? synthesizeWithElevenLabs(VOICE_PREVIEW_TEXT, credentials)
    : synthesizePlaceholder(VOICE_PREVIEW_TEXT);
});

/** Για τα tests. */
export function clearVoicePreviewCache(): void {
  previews.clear();
}

/** Το ελληνικό δείγμα μιας φωνής. Δεν γράφει αρχείο και δεν αγγίζει τις σκηνές. */
export async function getVoicePreview(voiceId?: string): Promise<VoicePreview> {
  const credentials = getElevenLabsCredentials(voiceId);
  // "el:<id>" για ElevenLabs, undefined για τον δοκιμαστικό τόνο.
  const { value, cached } = previews.get(
    credentials ? `el:${credentials.voiceId}` : undefined,
  );
  return { speech: await value, cached };
}
