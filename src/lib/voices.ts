// Φωνές αφήγησης (ElevenLabs): λίστα με ελληνικές περιγραφές και η ιεραρχία επιλογής
// σκηνή > επεισόδιο > κανάλι > ELEVENLABS_VOICE_ID. Χωρίς server: το χρησιμοποιούν UI και tests.
import { z } from "zod";
import type { ChannelPreset, Episode, Scene } from "../types/episode";

/** Τα voice IDs του ElevenLabs είναι αλφαριθμητικά (συνήθως 20 χαρακτήρες). */
export const VOICE_ID_PATTERN = /^[A-Za-z0-9]{1,64}$/;

export const voiceIdSchema = z
  .string()
  .trim()
  .regex(VOICE_ID_PATTERN, "Μη έγκυρο voice ID (μόνο γράμματα και αριθμοί)");

export type VoiceGender = "female" | "male" | "neutral";

export interface VoiceOption {
  id: string;
  /** Το όνομα της φωνής στο ElevenLabs, π.χ. «George». */
  name: string;
  /** Ελληνική περιγραφή, π.χ. «Ανδρική, ζεστή, αφηγηματική». */
  description: string;
  gender: VoiceGender;
  /**
   * Από πού ήρθε: τη λίστα της εφαρμογής, τον λογαριασμό ElevenLabs (π.χ. κλωνοποιημένη φωνή) ή
   * το ELEVENLABS_GREEK_VOICE_IDS του .env.local.
   */
  source: "builtin" | "account" | "env";
  /** Φωνή που δηλώνει ελληνικά (verified_languages, labels, όνομα) ή είναι στο ELEVENLABS_GREEK_VOICE_IDS. */
  isGreek?: boolean;
}

/**
 * Οι έτοιμες (premade) φωνές του ElevenLabs. Όλες μιλούν ελληνικά με το
 * eleven_multilingual_v2. Όταν υπάρχει ELEVENLABS_API_KEY, η λίστα έρχεται από τον λογαριασμό
 * (GET /api/voices) και περιέχει και τις δικές σου φωνές.
 */
export const BUILT_IN_VOICES: readonly VoiceOption[] = [
  { id: "JBFqnCBsd6RMkjVDRZzb", name: "George", description: "Ανδρική, ζεστή, αφηγηματική (ιστορίες, ντοκιμαντέρ)", gender: "male", source: "builtin" },
  { id: "onwK4e9ZLuTAKqWW03F9", name: "Daniel", description: "Ανδρική, βαθιά, επίσημη (ειδήσεις, ιστορία)", gender: "male", source: "builtin" },
  { id: "nPczCjzI2devNBz1zQrb", name: "Brian", description: "Ανδρική, βαθιά, ήρεμη (αφήγηση)", gender: "male", source: "builtin" },
  { id: "pqHfZKP75CvOlQylNhV4", name: "Bill", description: "Ανδρική, ώριμη, σοφή (μύθοι, παραμύθια)", gender: "male", source: "builtin" },
  { id: "TX3LPaxmHKxFdv7VOQHJ", name: "Liam", description: "Ανδρική, νεανική, δυναμική (Shorts, facts)", gender: "male", source: "builtin" },
  { id: "N2lVS1w4EtoT3dr4eOWO", name: "Callum", description: "Ανδρική, βραχνή, μυστηριακή (μυστήρια)", gender: "male", source: "builtin" },
  { id: "IKne3meq5aSn9XLyUdCD", name: "Charlie", description: "Ανδρική, χαλαρή, συζητητική", gender: "male", source: "builtin" },
  { id: "EXAVITQu4vr4xnSDxMaL", name: "Sarah", description: "Γυναικεία, ζεστή, σίγουρη (ενημερωτικά)", gender: "female", source: "builtin" },
  { id: "XrExE9yKIg1WjnnlVkGX", name: "Matilda", description: "Γυναικεία, φιλική, ήρεμη (παιδικά, παραμύθια)", gender: "female", source: "builtin" },
  { id: "pFZP5JQG7iQjIQuC4Bku", name: "Lily", description: "Γυναικεία, βελούδινη, αφηγηματική", gender: "female", source: "builtin" },
  { id: "Xb7hH8MSUJpSbSDYk0k2", name: "Alice", description: "Γυναικεία, καθαρή, εκπαιδευτική (explainers)", gender: "female", source: "builtin" },
  { id: "FGY2WhTYpPnrIDTdsKH5", name: "Laura", description: "Γυναικεία, ζωηρή, δυναμική (social, Shorts)", gender: "female", source: "builtin" },
];

export const GENDER_LABELS: Record<VoiceGender, string> = {
  female: "Γυναικείες φωνές",
  male: "Ανδρικές φωνές",
  neutral: "Άλλες φωνές",
};

export type VoiceSource = "scene" | "episode" | "preset" | "default";

export interface ResolvedVoice {
  /** undefined = η φωνή του ELEVENLABS_VOICE_ID στο .env.local. */
  voiceId: string | undefined;
  /** Από πού ήρθε: σκηνή, επεισόδιο, κανάλι ή το default του server. */
  source: VoiceSource;
}

const clean = (value: string | undefined) => value?.trim() || undefined;

/**
 * Ποια φωνή μιλά σε μια σκηνή: scene.voiceId > episode.voiceId > preset.defaultVoiceId >
 * ELEVENLABS_VOICE_ID (undefined εδώ· το συμπληρώνει ο server).
 */
export function resolveVoice({
  scene,
  episode,
  preset,
}: {
  scene?: Pick<Scene, "voiceId"> | null;
  episode?: Pick<Episode, "voiceId"> | null;
  preset?: Pick<ChannelPreset, "defaultVoiceId"> | null;
}): ResolvedVoice {
  const fromScene = clean(scene?.voiceId);
  if (fromScene) return { voiceId: fromScene, source: "scene" };
  const fromEpisode = clean(episode?.voiceId);
  if (fromEpisode) return { voiceId: fromEpisode, source: "episode" };
  const fromPreset = clean(preset?.defaultVoiceId);
  if (fromPreset) return { voiceId: fromPreset, source: "preset" };
  return { voiceId: undefined, source: "default" };
}

/** Το κλειδί που γράφεται στο audioMeta: το voice ID, ή "" για το ELEVENLABS_VOICE_ID. */
export const voiceKey = (voiceId: string | undefined): string => voiceId ?? "";

/**
 * Αν ο ήχος της σκηνής ηχογραφήθηκε με άλλη φωνή από αυτή που ισχύει τώρα. Μόνο για ήχο
 * ElevenLabs με γνωστή φωνή: ο δοκιμαστικός τόνος δεν έχει φωνή, και ο παλιός ήχος (πριν
 * υπάρξει αυτή η πληροφορία) δεν κρίνεται.
 */
export function isRecordedWithOtherVoice(
  scene: Pick<Scene, "audioUrl" | "audioMeta">,
  expected: ResolvedVoice,
): boolean {
  const meta = scene.audioMeta;
  if (!scene.audioUrl || !meta || meta.provider !== "elevenlabs") return false;
  if (meta.voiceId === undefined) return false;
  return meta.voiceId !== voiceKey(expected.voiceId);
}

/** «George — Ανδρική, ζεστή…», ή «Voice ID abc123…» για μια φωνή που δεν είναι στη λίστα. */
export function describeVoice(
  voiceId: string | undefined,
  voices: readonly VoiceOption[] = BUILT_IN_VOICES,
): string {
  if (!voiceId) return "Φωνή από το .env.local (ELEVENLABS_VOICE_ID)";
  const voice = voices.find((item) => item.id === voiceId);
  if (voice) return voice.name;
  return `Προσαρμοσμένο Voice ID (${voiceId.length > 10 ? `${voiceId.slice(0, 8)}…` : voiceId})`;
}

/** Η λίστα ομαδοποιημένη (γυναικείες, ανδρικές, άλλες) και ταξινομημένη ανά όνομα. */
export const GREEK_GROUP_LABEL = "Ελληνικές Φωνές (EL)";

/** «Γυναικεία» / «Ανδρική», για την ένδειξη στις ελληνικές φωνές. */
export const GENDER_SHORT: Record<VoiceGender, string> = {
  female: "Γυναικεία",
  male: "Ανδρική",
  neutral: "Φωνή",
};

export interface VoiceGroup {
  /** "greek" ή το φύλο: για React key. */
  key: "greek" | VoiceGender;
  /** Μόνο στις πολυγλωσσικές ομάδες. */
  gender?: VoiceGender;
  label: string;
  voices: VoiceOption[];
}

const byName = (a: VoiceOption, b: VoiceOption) => a.name.localeCompare(b.name, "el");

/**
 * Οι ομάδες του dropdown: πρώτα οι Ελληνικές Φωνές (EL) — όσες είναι στο
 * ELEVENLABS_GREEK_VOICE_IDS πρώτες, με τη σειρά τους — και μετά οι πολυγλωσσικές ανά φύλο.
 */
export function groupVoices(voices: readonly VoiceOption[]): VoiceGroup[] {
  const greek = voices.filter((voice) => voice.isGreek);
  const pinned = greek.filter((voice) => voice.source === "env");
  const groups: VoiceGroup[] = [];
  if (greek.length > 0) {
    groups.push({
      key: "greek",
      label: GREEK_GROUP_LABEL,
      voices: [
        ...pinned,
        ...greek.filter((voice) => voice.source !== "env").sort(byName),
      ],
    });
  }
  for (const gender of ["female", "male", "neutral"] as const) {
    const items = voices
      .filter((voice) => !voice.isGreek && voice.gender === gender)
      .sort(byName);
    if (items.length > 0) {
      groups.push({ key: gender, gender, label: GENDER_LABELS[gender], voices: items });
    }
  }
  return groups;
}

// --- Ελληνικές φωνές

const GREEK_TEXT = /greek|greece|ελλην|ελλαδ|ελλάδ/iu;
const GREEK_CODE = /^(?:el|ell|gre|el[-_]gr)$/i;

/**
 * Αν μια φωνή του ElevenLabs δηλώνει ελληνικά: verified_languages με "el", labels.language
 * "el"/"greek", accent «greek», ή «Greek»/«Ελληνικ…» στο όνομα ή στην περιγραφή.
 */
export function isGreekVoiceData(voice: {
  name?: string | null;
  description?: string | null;
  labels?: Record<string, string> | null;
  verified_languages?: readonly { language?: string | null; locale?: string | null; accent?: string | null }[] | null;
}): boolean {
  for (const entry of voice.verified_languages ?? []) {
    if (GREEK_CODE.test(entry.language?.trim() ?? "")) return true;
    if (/^el[-_]/i.test(entry.locale?.trim() ?? "")) return true;
    if (GREEK_TEXT.test(entry.accent ?? "")) return true;
  }
  const labels = voice.labels ?? {};
  const language = labels.language?.trim() ?? "";
  if (GREEK_CODE.test(language) || GREEK_TEXT.test(language)) return true;
  if (GREEK_TEXT.test(labels.accent ?? "")) return true;
  return GREEK_TEXT.test(`${voice.name ?? ""} ${voice.description ?? ""} ${labels.description ?? ""}`);
}

const GENDER_WORDS: Record<string, VoiceGender> = {
  female: "female",
  f: "female",
  woman: "female",
  γυναικεια: "female",
  γυναικα: "female",
  male: "male",
  m: "male",
  man: "male",
  ανδρικη: "male",
  ανδρας: "male",
};

const fold = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("el").trim();

/**
 * ELEVENLABS_GREEK_VOICE_IDS: ids χωρισμένα με κόμμα, το καθένα «id», «id:Όνομα» ή
 * «id:Όνομα|female» (ή male, ανδρική, γυναικεία). Άκυρα ids και διπλά αγνοούνται.
 */
export function parseGreekVoiceIds(raw: string | undefined): VoiceOption[] {
  const result: VoiceOption[] = [];
  const seen = new Set<string>();
  for (const entry of (raw ?? "").split(/[,;\n]/u)) {
    const colon = entry.indexOf(":");
    const idPart = colon < 0 ? entry : entry.slice(0, colon);
    const rest = colon < 0 ? "" : entry.slice(colon + 1);
    const id = idPart.trim();
    if (!VOICE_ID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    const [namePart = "", genderPart = ""] = rest.split("|");
    const gender = GENDER_WORDS[fold(genderPart)] ?? "neutral";
    const name = namePart.trim().slice(0, 60);
    result.push({
      id,
      name: name || `Ελληνική φωνή ${result.length + 1}`,
      description: `${GENDER_SHORT[gender] === "Φωνή" ? "Ελληνική φωνή" : `${GENDER_SHORT[gender]}, ελληνική`} (από το .env.local)`,
      gender,
      source: "env",
      isGreek: true,
    });
  }
  return result;
}

/**
 * Η τελική λίστα: οι φωνές του ELEVENLABS_GREEK_VOICE_IDS πρώτες (ως ελληνικές), μετά οι
 * ελληνικές του λογαριασμού, μετά οι υπόλοιπες. Μια φωνή του .env που υπάρχει ήδη στη λίστα
 * δεν διπλασιάζεται: κρατά το όνομα και το φύλο που δόθηκαν στο .env, αν δόθηκαν.
 */
export function mergeGreekVoices(
  voices: readonly VoiceOption[],
  pinned: readonly VoiceOption[],
): VoiceOption[] {
  const byId = new Map(voices.map((voice) => [voice.id, voice]));
  const first = pinned.map((voice) => {
    const known = byId.get(voice.id);
    if (!known) return voice;
    const namedInEnv = !voice.name.startsWith("Ελληνική φωνή ");
    return {
      ...known,
      name: namedInEnv ? voice.name : known.name,
      gender: voice.gender !== "neutral" ? voice.gender : known.gender,
      source: "env" as const,
      isGreek: true,
    };
  });
  const pinnedIds = new Set(pinned.map((voice) => voice.id));
  const rest = voices.filter((voice) => !pinnedIds.has(voice.id));
  return [
    ...first,
    ...rest.filter((voice) => voice.isGreek),
    ...rest.filter((voice) => !voice.isGreek),
  ];
}

/** Το κείμενο της επιλογής: στις ελληνικές φωνές μπαίνει πρώτα «Ανδρική/Γυναικεία». */
export function voiceOptionLabel(voice: VoiceOption): string {
  if (!voice.isGreek || voice.source === "env") return `${voice.name} — ${voice.description}`;
  const gender = GENDER_SHORT[voice.gender];
  return voice.description.startsWith(gender)
    ? `${voice.name} — ${voice.description}`
    : `${voice.name} — ${gender} · ${voice.description}`;
}

const GENDERS: Record<string, VoiceGender> = { female: "female", male: "male" };

/** Οι φωνές του λογαριασμού ElevenLabs (GET /v1/voices) σε VoiceOption. */
export function voicesFromElevenLabs(raw: unknown): VoiceOption[] {
  const parsed = z
    .object({
      voices: z.array(
        z.object({
          voice_id: z.string(),
          name: z.string().catch(""),
          category: z.string().optional().catch(undefined),
          description: z.string().nullish().catch(null),
          labels: z.record(z.string(), z.string()).nullish().catch(null),
          verified_languages: z
            .array(
              z.object({
                language: z.string().nullish(),
                locale: z.string().nullish(),
                accent: z.string().nullish(),
              }),
            )
            .nullish()
            .catch(null),
        }),
      ),
    })
    .safeParse(raw);
  if (!parsed.success) return [];
  const builtIn = new Map(BUILT_IN_VOICES.map((voice) => [voice.id, voice]));
  const seen = new Set<string>();
  const result: VoiceOption[] = [];
  for (const voice of parsed.data.voices) {
    if (!VOICE_ID_PATTERN.test(voice.voice_id) || seen.has(voice.voice_id)) continue;
    seen.add(voice.voice_id);
    const known = builtIn.get(voice.voice_id);
    const greek = isGreekVoiceData(voice);
    // Για τις premade φωνές κρατάμε την ελληνική περιγραφή μας.
    if (known) {
      result.push({ ...known, source: "account", ...(greek ? { isGreek: true } : {}) });
      continue;
    }
    const labels = voice.labels ?? {};
    const traits = [labels.description, labels.use_case, labels.accent]
      .map((value) => value?.replace(/[_-]+/g, " ").trim())
      .filter(Boolean);
    const kind =
      voice.category === "cloned" || voice.category === "professional"
        ? "Δική σου φωνή"
        : voice.category === "generated"
          ? "Σχεδιασμένη φωνή"
          : "Φωνή του λογαριασμού";
    result.push({
      id: voice.voice_id,
      name: voice.name.trim().slice(0, 60) || voice.voice_id,
      description: [kind, ...traits].join(", ").slice(0, 120),
      gender: GENDERS[labels.gender?.toLowerCase() ?? ""] ?? "neutral",
      source: "account",
      ...(greek ? { isGreek: true } : {}),
    });
  }
  return result;
}

// --- Ακρόαση δείγματος

/** Το ελληνικό δείγμα της «Ακρόασης δείγματος». Σταθερό, ώστε το cache να ισχύει ανά φωνή. */
export const VOICE_PREVIEW_TEXT =
  "Γεια σας! Έτσι ακούγεται η αφήγηση του επεισοδίου σας στα ελληνικά.";

/**
 * Cache ανά φωνή για τα δείγματα: η 2η ακρόαση της ίδιας φωνής δεν ξαναζητά ήχο (ούτε
 * χρεώνει χαρακτήρες). Ταυτόχρονα κλικ μοιράζονται το ίδιο αίτημα· ένα αποτυχημένο αίτημα
 * δεν μένει στο cache. Με όριο, ώστε να μη μεγαλώνει χωρίς τέλος.
 */
export function createPreviewCache<T>(
  load: (voiceId: string | undefined) => Promise<T>,
  { limit = 24, onEvict }: { limit?: number; onEvict?: (value: T) => void } = {},
) {
  const entries = new Map<string, Promise<T>>();
  return {
    get(voiceId: string | undefined): { value: Promise<T>; cached: boolean } {
      const key = voiceKey(voiceId?.trim() || undefined);
      const existing = entries.get(key);
      if (existing) {
        // Πιο πρόσφατο: στο τέλος της σειράς.
        entries.delete(key);
        entries.set(key, existing);
        return { value: existing, cached: true };
      }
      const value = load(voiceId?.trim() || undefined);
      entries.set(key, value);
      value.catch(() => {
        if (entries.get(key) === value) entries.delete(key);
      });
      while (entries.size > limit) {
        const [oldestKey, oldest] = entries.entries().next().value as [string, Promise<T>];
        entries.delete(oldestKey);
        if (onEvict) void oldest.then(onEvict, () => undefined);
      }
      return { value, cached: false };
    },
    has: (voiceId: string | undefined) => entries.has(voiceKey(voiceId?.trim() || undefined)),
    clear: () => entries.clear(),
    get size() {
      return entries.size;
    },
  };
}
