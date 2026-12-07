import {
  BUILT_IN_VOICES,
  mergeGreekVoices,
  parseGreekVoiceIds,
  voicesFromElevenLabs,
  type VoiceOption,
} from "../../lib/voices";

const VOICES_URL = "https://api.elevenlabs.io/v1/voices";
const TIMEOUT_MS = 8_000;
const CACHE_MS = 10 * 60_000;

export interface VoiceListResult {
  voices: VoiceOption[];
  source: "account" | "builtin";
  hasElevenLabs: boolean;
  hasDefaultVoice: boolean;
  /** Πόσες φωνές είναι ελληνικές (λογαριασμός ή ELEVENLABS_GREEK_VOICE_IDS). */
  greekCount: number;
  notice?: string;
}

let cache: { key: string; at: number; voices: VoiceOption[] } | null = null;

/** Για τα tests: η επόμενη κλήση ξαναρωτά το ElevenLabs. */
export function clearVoiceCache(): void {
  cache = null;
}

/**
 * Οι διαθέσιμες φωνές, με τις ελληνικές πρώτες. Με ELEVENLABS_API_KEY, οι φωνές του λογαριασμού
 * (μαζί με τις κλωνοποιημένες), κρατημένες 10 λεπτά· οι ελληνικές αναγνωρίζονται από τα
 * verified_languages και τα labels τους. Οι φωνές του ELEVENLABS_GREEK_VOICE_IDS μπαίνουν πάντα
 * πρώτες, και χωρίς κλειδί. Αν το ElevenLabs δεν απαντήσει, η λίστα της εφαρμογής, ώστε η
 * επιλογή φωνής να δουλεύει πάντα.
 */
export async function listVoices(): Promise<VoiceListResult> {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  const hasDefaultVoice = Boolean(process.env.ELEVENLABS_VOICE_ID?.trim());
  const pinned = parseGreekVoiceIds(process.env.ELEVENLABS_GREEK_VOICE_IDS);
  const result = (
    voices: readonly VoiceOption[],
    source: VoiceListResult["source"],
    notice?: string,
  ): VoiceListResult => {
    const merged = mergeGreekVoices(voices, pinned);
    return {
      voices: merged,
      source,
      hasElevenLabs: Boolean(apiKey),
      hasDefaultVoice,
      greekCount: merged.filter((voice) => voice.isGreek).length,
      ...(notice ? { notice } : {}),
    };
  };
  if (!apiKey) return result(BUILT_IN_VOICES, "builtin");

  if (cache && cache.key === apiKey && Date.now() - cache.at < CACHE_MS) {
    return result(cache.voices, "account");
  }
  try {
    const response = await fetch(VOICES_URL, {
      headers: { "xi-api-key": apiKey, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      return result(
        BUILT_IN_VOICES,
        "builtin",
        response.status === 401
          ? "Το ElevenLabs απέρριψε το κλειδί (ή δεν έχει δικαίωμα να διαβάσει φωνές): εμφανίζονται οι έτοιμες φωνές."
          : `Το ElevenLabs δεν έδωσε τη λίστα φωνών (σφάλμα ${response.status}): εμφανίζονται οι έτοιμες φωνές.`,
      );
    }
    const voices = voicesFromElevenLabs(await response.json());
    if (voices.length === 0) return result(BUILT_IN_VOICES, "builtin");
    cache = { key: apiKey, at: Date.now(), voices };
    return result(voices, "account");
  } catch {
    return result(
      BUILT_IN_VOICES,
      "builtin",
      "Δεν υπήρξε σύνδεση με το ElevenLabs: εμφανίζονται οι έτοιμες φωνές.",
    );
  }
}
