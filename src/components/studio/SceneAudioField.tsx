import {
  AudioLines,
  CircleCheck,
  LoaderCircle,
  RefreshCw,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { usePronunciations } from "@/hooks/usePronunciations";
import { generateSceneAudio, type GeneratedAudio } from "@/lib/api-client";
import {
  getAudioStatus,
  getClippedSeconds,
  getSceneAudioRequest,
} from "@/lib/scene";
import {
  describeVoice,
  isRecordedWithOtherVoice,
  resolveVoice,
} from "@/lib/voices";
import type { ChannelPreset, Episode, Scene } from "@/types/episode";
import { Button, Note } from "./ui";
import { useVoices, VoiceSelect } from "./VoiceSelect";

const PROVIDER_LABELS = {
  elevenlabs: "ElevenLabs",
  placeholder: "Δοκιμαστικός τόνος",
} as const;

export const SceneAudioField = ({
  scene,
  episodeVoiceId,
  preset,
  onGenerated,
  onVoiceChange,
}: {
  scene: Scene;
  /** Η φωνή του επεισοδίου (Panel Ήχου), αν έχει οριστεί. */
  episodeVoiceId?: Episode["voiceId"];
  preset: Pick<ChannelPreset, "defaultVoiceId">;
  onGenerated: (
    audio: GeneratedAudio,
    sourceText: string,
    voiceId: string | undefined,
  ) => void;
  onVoiceChange: (voiceId: string | undefined) => void;
}) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { rules } = usePronunciations();
  const { voices } = useVoices();
  const episode = { voiceId: episodeVoiceId };
  // Το λεξικό προφοράς εφαρμόζεται εδώ, πριν σταλεί το κείμενο. Οι υπότιτλοι δεν αλλάζουν.
  const { text: spokenText, voiceId } = getSceneAudioRequest(
    scene,
    episode,
    preset,
    rules ?? [],
  );
  const status = getAudioStatus(scene, rules);
  const clippedSeconds = getClippedSeconds(scene);
  const otherVoice = isRecordedWithOtherVoice(
    scene,
    resolveVoice({ scene, episode, preset }),
  );
  const inherited = resolveVoice({ episode, preset }).voiceId;

  const generate = async () => {
    setIsGenerating(true);
    setError(null);
    try {
      const audio = await generateSceneAudio(scene.id, spokenText, {
        voiceId,
        // Υπάρχει ήδη ήχος: Regenerate, ακόμη κι αν το κείμενο δεν άλλαξε.
        force: Boolean(scene.audioUrl),
      });
      onGenerated(audio, spokenText, voiceId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setIsGenerating(false);
    }
  };

  const hasAudio = Boolean(scene.audioUrl);

  return (
    <div className="space-y-2 border-t border-line pt-3" data-scene-audio>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          variant={status === "ready" && !otherVoice ? "secondary" : "primary"}
          disabled={isGenerating || spokenText === "" || rules === null}
          title={
            hasAudio
              ? "Ξαναφτιάχνει τον ήχο της σκηνής με τη φωνή που ισχύει τώρα"
              : undefined
          }
          onClick={() => void generate()}
        >
          {isGenerating ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          ) : hasAudio ? (
            <RefreshCw className="size-4" aria-hidden />
          ) : (
            <AudioLines className="size-4" aria-hidden />
          )}
          {isGenerating
            ? "Δημιουργία ήχου…"
            : hasAudio
              ? "Regenerate φωνής"
              : "Generate Audio"}
        </Button>

        {scene.audioUrl && scene.audioMeta ? (
          <Note
            tone={status === "ready" ? "ok" : "warn"}
            icon={
              status === "ready" ? (
                <CircleCheck aria-hidden />
              ) : (
                <TriangleAlert aria-hidden />
              )
            }
          >
            {status === "ready"
              ? `${PROVIDER_LABELS[scene.audioMeta.provider]}${
                  scene.audioMeta.provider === "elevenlabs" &&
                  scene.audioMeta.voiceId !== undefined
                    ? ` · ${describeVoice(scene.audioMeta.voiceId || undefined, voices)}`
                    : ""
                }, ${scene.audioMeta.durationInSeconds.toFixed(2)} δευτ.`
              : "Το κείμενο ή το λεξικό άλλαξε. Ξαναφτιάξε τον ήχο της σκηνής."}
          </Note>
        ) : (
          <Note tone="muted">
            {spokenText === ""
              ? "Γράψε κείμενο για να δημιουργηθεί ήχος."
              : "Χωρίς ήχο ακόμη"}
          </Note>
        )}
      </div>
      <div className="max-w-sm">
        <VoiceSelect
          id={`scene-voice-${scene.id}`}
          label="Φωνή σκηνής"
          compact
          value={scene.voiceId}
          inheritLabel={`Φωνή επεισοδίου (${describeVoice(inherited, voices)})`}
          voices={voices}
          onChange={onVoiceChange}
        />
      </div>
      {otherVoice ? (
        <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
          Ο ήχος ηχογραφήθηκε με άλλη φωνή (
          {describeVoice(scene.audioMeta?.voiceId || undefined, voices)}). Πάτησε
          «Regenerate φωνής» για τη φωνή {describeVoice(voiceId, voices)}.
        </Note>
      ) : null}
      {clippedSeconds > 0 ? (
        <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
          Η σκηνή είναι πιο σύντομη από τον ήχο: κόβονται τα τελευταία{" "}
          {clippedSeconds.toFixed(2)} δευτ.
        </Note>
      ) : null}
      {error ? (
        <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
          {error}
        </Note>
      ) : null}
    </div>
  );
};
