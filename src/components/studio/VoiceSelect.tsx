import { LoaderCircle, Play, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  fetchVoicePreview,
  fetchVoices,
  type VoiceList,
} from "@/lib/api-client";
import {
  BUILT_IN_VOICES,
  createPreviewCache,
  groupVoices,
  VOICE_ID_PATTERN,
  voiceOptionLabel,
  type VoiceOption,
} from "@/lib/voices";
import type { TtsProvider } from "@/types/episode";
import { Button, FieldLabel } from "./ui";

const CUSTOM = "__custom__";

const FALLBACK: VoiceList = {
  voices: [...BUILT_IN_VOICES],
  source: "builtin",
  hasElevenLabs: false,
  hasDefaultVoice: false,
};

// Μία κλήση στο /api/voices για όλο το Studio (κανάλι, επεισόδιο και κάθε σκηνή).
let shared: Promise<VoiceList> | null = null;

/** Οι διαθέσιμες φωνές: του λογαριασμού ElevenLabs, ή η λίστα της εφαρμογής. */
export function useVoices(): VoiceList {
  const [list, setList] = useState<VoiceList>(FALLBACK);
  useEffect(() => {
    let active = true;
    shared ??= fetchVoices().catch(() => {
      shared = null;
      return FALLBACK;
    });
    void shared.then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, []);
  return list;
}

// --- Ακρόαση δείγματος

interface PreviewClip {
  url: string;
  provider: TtsProvider;
}

/**
 * Τα δείγματα που έχουν ήδη ακουστεί, ανά φωνή: η 2η ακρόαση παίζει από τη μνήμη του browser,
 * χωρίς νέο αίτημα και χωρίς χρέωση. Τα παλιότερα αποδεσμεύονται.
 */
const previewClips = createPreviewCache<PreviewClip>(
  async (voiceId) => {
    const { blob, provider } = await fetchVoicePreview(voiceId);
    return { url: URL.createObjectURL(blob), provider };
  },
  { onEvict: (clip) => URL.revokeObjectURL(clip.url) },
);

// Παίζει ένα δείγμα τη φορά, σε όλο το Studio.
let stopActive: (() => void) | null = null;

/** «Ακρόαση δείγματος» (play/stop): ένα σύντομο ελληνικό κείμενο με τη φωνή που ισχύει. */
export const VoicePreviewButton = ({
  voiceId,
}: {
  /** undefined = η φωνή του ELEVENLABS_VOICE_ID. */
  voiceId: string | undefined;
}) => {
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const [error, setError] = useState<string | null>(null);
  const [provider, setProvider] = useState<TtsProvider | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      stopRef.current?.();
    },
    [],
  );

  const stop = () => {
    stopRef.current?.();
    stopRef.current = null;
    setState("idle");
  };

  const play = async () => {
    stopActive?.();
    setError(null);
    setState("loading");
    let cancelled = false;
    const cancelLoading = () => {
      cancelled = true;
      setState("idle");
    };
    stopRef.current = cancelLoading;
    stopActive = cancelLoading;
    try {
      const clip = await previewClips.get(voiceId).value;
      if (cancelled) return;
      setProvider(clip.provider);
      const audio = new Audio(clip.url);
      const halt = () => {
        audio.pause();
        audio.currentTime = 0;
        setState("idle");
        if (stopActive === halt) stopActive = null;
      };
      audio.addEventListener("ended", halt);
      stopRef.current = halt;
      stopActive = halt;
      await audio.play();
      setState("playing");
    } catch (cause) {
      if (cancelled) return;
      setState("idle");
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return (
    <div className="mt-2 space-y-1" data-voice-preview>
      <Button
        className="min-h-9 px-3 text-sm"
        aria-pressed={state === "playing"}
        onClick={() => (state === "idle" ? void play() : stop())}
      >
        {state === "loading" ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
        ) : state === "playing" ? (
          <Square className="size-4" aria-hidden />
        ) : (
          <Play className="size-4" aria-hidden />
        )}
        {state === "playing"
          ? "Διακοπή"
          : state === "loading"
            ? "Φόρτωση δείγματος…"
            : "Ακρόαση δείγματος"}
      </Button>
      {provider === "placeholder" ? (
        <p className="text-xs text-muted">
          Δοκιμαστικός τόνος: η πραγματική φωνή ακούγεται με ELEVENLABS_API_KEY.
        </p>
      ) : null}
      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </div>
  );
};

/**
 * Επιλογή φωνής με «κληρονομιά»: η πρώτη επιλογή (κενό) σημαίνει «όπως το επίπεδο από πάνω»
 * (κανάλι, επεισόδιο ή ELEVENLABS_VOICE_ID). Υπάρχει και «Προσαρμοσμένο Voice ID» για
 * επικόλληση οποιουδήποτε ElevenLabs Voice ID.
 */
export const VoiceSelect = ({
  id,
  label,
  hint,
  value,
  inheritLabel,
  voices,
  onChange,
  compact = false,
  preview,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string | undefined;
  /** Η πρώτη επιλογή, π.χ. «Φωνή καναλιού (George)». */
  inheritLabel: string;
  voices: readonly VoiceOption[];
  onChange: (voiceId: string | undefined) => void;
  compact?: boolean;
  /**
   * Δείχνει την «Ακρόαση δείγματος». Η τιμή είναι η φωνή που ισχύει όταν η επιλογή είναι κενή
   * (κληρονομιά)· undefined = ELEVENLABS_VOICE_ID.
   */
  preview?: { inheritedVoiceId: string | undefined };
}) => {
  const known = value ? voices.some((voice) => voice.id === value) : true;
  // Το custom πεδίο μένει ανοιχτό όσο το voice ID δεν είναι στη λίστα ή μόλις επιλέχθηκε.
  const [customOpen, setCustomOpen] = useState(!known);
  const [draft, setDraft] = useState(known ? "" : (value ?? ""));
  const showCustom = customOpen || !known;
  const draftValid = draft === "" || VOICE_ID_PATTERN.test(draft.trim());

  const selected = showCustom ? CUSTOM : (value ?? "");
  const fieldClass = compact ? "field min-h-9 py-1 text-sm" : "field min-h-11";

  return (
    <div>
      <FieldLabel htmlFor={id} hint={hint}>
        {label}
      </FieldLabel>
      <select
        id={id}
        className={fieldClass}
        value={selected}
        onChange={(event) => {
          const next = event.target.value;
          if (next === CUSTOM) {
            setCustomOpen(true);
            setDraft(value && !known ? value : "");
            return;
          }
          setCustomOpen(false);
          onChange(next || undefined);
        }}
      >
        <option value="">{inheritLabel}</option>
        {groupVoices(voices).map((group) => (
          <optgroup key={group.key} label={group.label}>
            {group.voices.map((voice) => (
              <option key={voice.id} value={voice.id}>
                {voiceOptionLabel(voice)}
              </option>
            ))}
          </optgroup>
        ))}
        <option value={CUSTOM}>Προσαρμοσμένο Voice ID…</option>
      </select>
      {showCustom ? (
        <div className="mt-2">
          <label htmlFor={`${id}-custom`} className="sr-only">
            ElevenLabs Voice ID
          </label>
          <input
            id={`${id}-custom`}
            className={`${fieldClass} font-mono`}
            maxLength={64}
            autoComplete="off"
            spellCheck={false}
            placeholder="Επικόλλησε ElevenLabs Voice ID"
            aria-invalid={!draftValid}
            value={draft}
            onChange={(event) => {
              const next = event.target.value.trim();
              setDraft(next);
              if (next === "") onChange(undefined);
              else if (VOICE_ID_PATTERN.test(next)) onChange(next);
            }}
          />
          <p className={`mt-1 text-xs ${draftValid ? "text-muted" : "text-danger"}`}>
            {draftValid
              ? "Από το ElevenLabs › Voices › «Copy voice ID». Κενό = όπως παραπάνω."
              : "Το voice ID έχει μόνο λατινικά γράμματα και αριθμούς."}
          </p>
        </div>
      ) : null}
      {compact ? null : (
        <p className="mt-1 text-xs text-muted">
          {voices.some((voice) => voice.isGreek)
            ? "Οι «Ελληνικές Φωνές (EL)» είναι πρώτες. "
            : ""}
          Όλες οι φωνές ElevenLabs (multilingual_v2 / flash_v2_5) μιλούν και
          ελληνικά.
        </p>
      )}
      {preview ? (
        <VoicePreviewButton
          voiceId={
            showCustom
              ? draftValid && draft
                ? draft
                : preview.inheritedVoiceId
              : (value ?? preview.inheritedVoiceId)
          }
        />
      ) : null}
    </div>
  );
};
