import { ArrowDown, ArrowUp, Play, Trash2 } from "lucide-react";
import { memo, type Dispatch } from "react";
import type { EditableSceneFields, EpisodeAction } from "@/lib/episode-reducer";
import { MAX_TEXT_LENGTH } from "@/lib/episode-schema";
import { getSceneTitle, getSpokenText } from "@/lib/scene";
import { CAMERA_MOTION_LABELS } from "@/lib/scene-effects";
import type { ChannelPreset, Scene, SceneEffects } from "@/types/episode";
import { DurationField } from "./DurationField";
import { MotionField } from "./MotionField";
import { SceneAudioField } from "./SceneAudioField";
import { SceneImageField } from "./SceneImageField";
import { SceneVisualFields } from "./SceneVisualFields";
import { SpokenTextPreview } from "./SpokenTextPreview";
import { FieldLabel, IconButton } from "./ui";

export const SceneCard = memo(function SceneCard({
  scene,
  preset,
  episodeVoiceId,
  episodeEffects,
  isLast,
  dispatch,
  onPreview,
}: {
  scene: Scene;
  preset: ChannelPreset;
  /** Η φωνή του επεισοδίου· η σκηνή την κληρονομεί αν δεν έχει δική της. */
  episodeVoiceId?: string;
  /** Τα εφέ του επεισοδίου: αν ορίζουν κίνηση κάμερας, αυτή υπερισχύει της «Κίνησης» της σκηνής. */
  episodeEffects?: SceneEffects;
  isLast: boolean;
  dispatch: Dispatch<EpisodeAction>;
  onPreview: (sceneId: string) => void;
}) {
  const { id } = scene;
  const edit = (patch: Partial<EditableSceneFields>) =>
    dispatch({ type: "edit-scene", id, patch });

  const remove = () => {
    const hasContent = Boolean(
      scene.narrationText.trim() ||
      scene.ttsText.trim() ||
      scene.imageUrl ||
      scene.audioUrl,
    );
    if (
      !hasContent ||
      window.confirm(`Να διαγραφεί η σκηνή «${getSceneTitle(scene)}»;`)
    ) {
      dispatch({ type: "remove-scene", id });
    }
  };

  return (
    <li
      id={`scene-${id}`}
      tabIndex={-1}
      className="@container scroll-mt-4 rounded-xl border border-line bg-raised/60 outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <div className="flex items-center gap-1 border-b border-line py-1.5 pr-2 pl-4">
        <span className="w-6 shrink-0 text-lg font-extrabold text-accent tabular-nums">
          {scene.order + 1}
        </span>
        <input
          aria-label={`Τίτλος σκηνής ${scene.order + 1}`}
          className="min-h-10 min-w-0 flex-1 rounded-md bg-transparent px-2 font-bold placeholder:text-muted"
          placeholder={`Σκηνή ${scene.order + 1}`}
          maxLength={200}
          value={scene.title ?? ""}
          onChange={(event) => edit({ title: event.target.value })}
        />
        <IconButton
          label="Προβολή από αυτή τη σκηνή"
          onClick={() => onPreview(id)}
        >
          <Play className="size-4" aria-hidden />
        </IconButton>
        <IconButton
          label="Μετακίνηση πάνω"
          disabled={scene.order === 0}
          onClick={() => dispatch({ type: "move-scene", id, offset: -1 })}
        >
          <ArrowUp className="size-4" aria-hidden />
        </IconButton>
        <IconButton
          label="Μετακίνηση κάτω"
          disabled={isLast}
          onClick={() => dispatch({ type: "move-scene", id, offset: 1 })}
        >
          <ArrowDown className="size-4" aria-hidden />
        </IconButton>
        <IconButton
          label="Διαγραφή σκηνής"
          onClick={remove}
          className="hover:text-danger"
        >
          <Trash2 className="size-4" aria-hidden />
        </IconButton>
      </div>

      <div className="space-y-4 p-4">
        <div>
          <FieldLabel
            htmlFor={`narration-${id}`}
            hint="όπως φαίνεται στην οθόνη"
          >
            Υπότιτλοι
          </FieldLabel>
          <textarea
            id={`narration-${id}`}
            className="field min-h-20 resize-y"
            rows={3}
            maxLength={MAX_TEXT_LENGTH}
            placeholder="Τι διαβάζει ο θεατής σε αυτή τη σκηνή;"
            value={scene.narrationText}
            onChange={(event) => edit({ narrationText: event.target.value })}
          />
        </div>
        <div>
          <FieldLabel
            htmlFor={`tts-${id}`}
            hint="τόνοι, παύσεις, αριθμοί ολογράφως"
          >
            Κείμενο εκφώνησης
          </FieldLabel>
          <textarea
            id={`tts-${id}`}
            className="field min-h-20 resize-y"
            rows={3}
            maxLength={MAX_TEXT_LENGTH}
            placeholder="Κενό = διαβάζονται οι υπότιτλοι όπως είναι."
            value={scene.ttsText}
            onChange={(event) => edit({ ttsText: event.target.value })}
          />
          <SpokenTextPreview text={getSpokenText(scene)} />
        </div>

        <div className="grid gap-4 @lg:grid-cols-[minmax(0,11rem)_minmax(0,1fr)]">
          <SceneImageField
            scene={scene}
            onChange={(imageUrl) => edit({ imageUrl })}
          />
          <div className="space-y-3">
            <MotionField
              sceneId={id}
              value={scene.motionType}
              onChange={(motionType) => edit({ motionType })}
              overriddenBy={
                scene.effects?.motion
                  ? `Εφέ σκηνής (Timeline): ${CAMERA_MOTION_LABELS[scene.effects.motion]}`
                  : episodeEffects?.motion
                    ? `Εφέ επεισοδίου (Στυλ): ${CAMERA_MOTION_LABELS[episodeEffects.motion]}`
                    : undefined
              }
            />
            <div className="max-w-56">
              <DurationField
                scene={scene}
                onChange={(seconds) =>
                  dispatch({ type: "set-duration", id, seconds })
                }
                onReset={() => dispatch({ type: "reset-duration", id })}
              />
            </div>
          </div>
        </div>

        <SceneVisualFields scene={scene} preset={preset} onChange={edit} />

        <SceneAudioField
          scene={scene}
          episodeVoiceId={episodeVoiceId}
          preset={preset}
          onGenerated={(audio, sourceText, voiceId) =>
            dispatch({ type: "audio-generated", id, audio, sourceText, voiceId })
          }
          onVoiceChange={(voiceId) => edit({ voiceId })}
        />
      </div>
    </li>
  );
});
