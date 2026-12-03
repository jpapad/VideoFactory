import {
  AudioLines,
  CircleCheck,
  LoaderCircle,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { usePronunciations } from "@/hooks/usePronunciations";
import { generateSceneAudio, type GeneratedAudio } from "@/lib/api-client";
import { getAudioStatus, getClippedSeconds, getTtsInput } from "@/lib/scene";
import type { Scene } from "@/types/episode";
import { Button, Note } from "./ui";

const PROVIDER_LABELS = {
  elevenlabs: "ElevenLabs",
  placeholder: "Δοκιμαστικός τόνος",
} as const;

export const SceneAudioField = ({
  scene,
  voiceId,
  onGenerated,
}: {
  scene: Scene;
  /** Η φωνή ElevenLabs του καναλιού, αν έχει οριστεί στο preset. */
  voiceId?: string;
  onGenerated: (audio: GeneratedAudio, sourceText: string) => void;
}) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { rules } = usePronunciations();
  // Το λεξικό προφοράς εφαρμόζεται εδώ, πριν σταλεί το κείμενο. Οι υπότιτλοι δεν αλλάζουν.
  const spokenText = getTtsInput(scene, rules ?? []);
  const status = getAudioStatus(scene, rules);
  const clippedSeconds = getClippedSeconds(scene);

  const generate = async () => {
    setIsGenerating(true);
    setError(null);
    try {
      const audio = await generateSceneAudio(scene.id, spokenText, {
        voiceId,
      });
      onGenerated(audio, spokenText);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-2 border-t border-line pt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          variant={status === "ready" ? "secondary" : "primary"}
          disabled={isGenerating || spokenText === "" || rules === null}
          onClick={() => void generate()}
        >
          {isGenerating ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          ) : (
            <AudioLines className="size-4" aria-hidden />
          )}
          {isGenerating ? "Δημιουργία ήχου…" : "Generate Audio"}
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
              ? `${PROVIDER_LABELS[scene.audioMeta.provider]}, ${scene.audioMeta.durationInSeconds.toFixed(2)} δευτ.`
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
