import {
  ArrowLeft,
  ArrowRight,
  Plus,
  RefreshCw,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useState, type Dispatch } from "react";
import type { EpisodeAction } from "@/lib/episode-reducer";
import { getAudioStatus, getSceneTitle, getSpokenText, type AudioStatus } from "@/lib/scene";
import { EFFECT_AXIS_LABELS, effectLabel, getSceneOverrides } from "@/lib/scene-effects";
import {
  computeSceneTimeline,
  formatSceneSeconds,
  formatTimeRange,
  formatTimecode,
  type SceneTimingSource,
} from "@/lib/scene-timeline";
import {
  isRecordedWithOtherVoice,
  resolveVoice,
  type VoiceOption,
} from "@/lib/voices";
import type { ChannelPreset, Episode, Scene } from "@/types/episode";
import type { PronunciationRule } from "@/types/pronunciation";
import { SceneEffectsPanel } from "./EffectsFields";
import { HelpPopover } from "./HelpPopover";
import { Button, IconButton, Note } from "./ui";

/** Η κατάσταση ήχου στο timeline: όπως στη λίστα σκηνών, και «άλλη φωνή» όταν άλλαξε η φωνή. */
export type TimelineAudioState = AudioStatus | "other-voice" | "silent";

const AUDIO_BADGE: Record<TimelineAudioState, [label: string, tone: string]> = {
  ready: ["Ήχος ✓", "bg-ok/12 text-green-300"],
  stale: ["Χρειάζεται ενημέρωση", "bg-warn/14 text-amber-300"],
  "other-voice": ["Άλλη φωνή", "bg-warn/14 text-amber-300"],
  missing: ["Λείπει ήχος", "bg-danger/14 text-red-300"],
  silent: ["Χωρίς κείμενο", "bg-white/6 text-muted"],
};

const SOURCE_HINT: Record<SceneTimingSource, string> = {
  audio: "από τη διάρκεια του ήχου",
  manual: "διάρκεια που όρισες με το χέρι",
  estimate: "εκτίμηση από τις λέξεις, ώσπου να φτιαχτεί ήχος",
  fixed: "σκηνή χωρίς κείμενο",
};

/** Τι δείχνει το timeline για τον ήχο μιας σκηνής. */
export function getTimelineAudioState(
  scene: Scene,
  episode: Pick<Episode, "voiceId">,
  preset: Pick<ChannelPreset, "defaultVoiceId">,
  rules: readonly PronunciationRule[] | null,
): TimelineAudioState {
  if (!getSpokenText(scene)) return scene.audioUrl ? "ready" : "silent";
  const status = getAudioStatus(scene, rules);
  if (status !== "ready") return status;
  return isRecordedWithOtherVoice(scene, resolveVoice({ scene, episode, preset }))
    ? "other-voice"
    : "ready";
}

/** Σύντομο όνομα φωνής για την κάρτα: όνομα, «Voice ID …» ή «.env». */
function shortVoiceName(voiceId: string | undefined, voices: readonly VoiceOption[]): string {
  if (!voiceId) return "Φωνή .env";
  const known = voices.find((voice) => voice.id === voiceId);
  return known ? known.name : `ID ${voiceId.slice(0, 6)}…`;
}

/**
 * Το Timeline Σκηνών: όλες οι σκηνές στη σειρά, με χρονικό παράθυρο, εικόνα, ήχο και φωνή.
 * Κλικ σε σκηνή = επεξεργασία της (καρτέλα «Σκηνή»). Η επιλεγμένη σκηνή μετακινείται με τα
 * βέλη ή με drag & drop, και τα χρονικά σημεία ξαναϋπολογίζονται αμέσως.
 */
export const SceneTimeline = ({
  episode,
  preset,
  rules,
  voices,
  selectedId,
  needsRerender = false,
  onEdit,
  onInsertAfter,
  onRemove,
  onOpenExport,
  dispatch,
}: {
  episode: Episode;
  preset: ChannelPreset;
  rules: readonly PronunciationRule[] | null;
  voices: readonly VoiceOption[];
  selectedId: string | null;
  /** Υπάρχει MP4, αλλά το επεισόδιο άλλαξε από τότε. */
  needsRerender?: boolean;
  /** Επιλογή σκηνής για επεξεργασία (κείμενο, κάρτα, εικόνα, Regenerate φωνής). */
  onEdit: (sceneId: string) => void;
  /** Νέα σκηνή μετά από αυτή (ή στην αρχή, με null). */
  onInsertAfter: (sceneId: string | null) => void;
  onRemove: (scene: Scene) => void;
  onOpenExport?: () => void;
  dispatch: Dispatch<EpisodeAction>;
}) => {
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const timeline = computeSceneTimeline(episode.scenes);
  const scenes = [...episode.scenes].sort((a, b) => a.order - b.order);
  const selectedIndex = scenes.findIndex((scene) => scene.id === selectedId);
  const selected = selectedIndex >= 0 ? scenes[selectedIndex] : null;
  const portrait = preset.aspectRatio === "9:16";

  const endDrag = () => {
    setDragging(null);
    setDropIndex(null);
  };

  return (
    <section
      aria-labelledby="scene-timeline-heading"
      data-scene-timeline
      className="space-y-2 border-t border-white/6 bg-panel px-4 pt-2.5 pb-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="scene-timeline-heading" className="overline text-ink-2">
          Timeline σκηνών
        </h2>
        <HelpPopover topic="scene-cards" />
        <span className="text-xs text-subtle tabular-nums" data-timeline-total>
          {scenes.length} {scenes.length === 1 ? "σκηνή" : "σκηνές"} ·{" "}
          {timeline.estimated ? "≈" : ""}
          {formatTimecode(timeline.totalSec)}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <IconButton
            label="Μετακίνηση της επιλεγμένης σκηνής νωρίτερα"
            disabled={!selected || selectedIndex === 0}
            onClick={() =>
              selected && dispatch({ type: "move-scene", id: selected.id, offset: -1 })
            }
          >
            <ArrowLeft className="size-4" aria-hidden />
          </IconButton>
          <IconButton
            label="Μετακίνηση της επιλεγμένης σκηνής αργότερα"
            disabled={!selected || selectedIndex === scenes.length - 1}
            onClick={() =>
              selected && dispatch({ type: "move-scene", id: selected.id, offset: 1 })
            }
          >
            <ArrowRight className="size-4" aria-hidden />
          </IconButton>
          <Button
            variant="ghost"
            className="min-h-9 px-2.5 text-[13px]"
            onClick={() => onInsertAfter(selected?.id ?? scenes.at(-1)?.id ?? null)}
            title="Νέα σκηνή μετά την επιλεγμένη"
          >
            <Plus className="size-4" aria-hidden />
            Σκηνή μετά
          </Button>
          <IconButton
            label="Αφαίρεση της επιλεγμένης σκηνής"
            disabled={!selected}
            className="hover:text-danger"
            onClick={() => selected && onRemove(selected)}
          >
            <Trash2 className="size-4" aria-hidden />
          </IconButton>
        </div>
      </div>

      {needsRerender ? (
        <div className="flex flex-wrap items-center gap-2" data-needs-rerender>
          <Note tone="warn" icon={<RefreshCw aria-hidden />}>
            Το επεισόδιο άλλαξε μετά το τελευταίο MP4. Τα αρχεία του μένουν όπως είναι·
            κάνε ξανά Export για ενημερωμένο βίντεο.
          </Note>
          {onOpenExport ? (
            <Button className="min-h-9 px-3 text-sm" onClick={onOpenExport}>
              Νέο Export
            </Button>
          ) : null}
        </div>
      ) : null}

      {scenes.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong p-3 text-center text-xs text-muted">
          Κενό timeline: πρόσθεσε σκηνή.
        </p>
      ) : (
        <ol
          aria-label="Σκηνές του timeline"
          className="flex gap-2 overflow-x-auto pb-1"
          onDragOver={(event) => {
            if (dragging) event.preventDefault();
          }}
        >
          {scenes.map((scene, index) => {
            const timing = timeline.scenes[index];
            const audio = getTimelineAudioState(scene, episode, preset, rules);
            const voice = resolveVoice({ scene, episode, preset });
            const isSelected = scene.id === selectedId;
            const [audioLabel, audioTone] = AUDIO_BADGE[audio];
            const number = String(index + 1).padStart(2, "0");
            const audioSeconds = scene.audioMeta?.durationInSeconds;
            const overrides = getSceneOverrides(scene);
            return (
              <li
                key={scene.id}
                data-timeline-scene={scene.id}
                draggable
                onDragStart={(event) => {
                  setDragging(scene.id);
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", scene.id);
                }}
                onDragEnter={() => dragging && setDropIndex(index)}
                onDrop={(event) => {
                  event.preventDefault();
                  if (dragging && dragging !== scene.id) {
                    dispatch({ type: "move-scene-to", id: dragging, index });
                  }
                  endDrag();
                }}
                onDragEnd={endDrag}
                className={`w-44 shrink-0 rounded-xl border transition-colors duration-150 ${
                  isSelected
                    ? "border-accent bg-accent/7"
                    : dropIndex === index && dragging
                      ? "border-accent/60 bg-raised"
                      : "border-line bg-raised hover:border-white/20"
                } ${dragging === scene.id ? "opacity-50" : ""}`}
              >
                <button
                  type="button"
                  aria-current={isSelected ? "true" : undefined}
                  aria-label={`Σκηνή ${index + 1}: ${getSceneTitle(scene)}, ${formatTimeRange(timing)}. Επεξεργασία`}
                  onClick={() => onEdit(scene.id)}
                  className="flex w-full flex-col gap-1.5 p-2 text-left"
                >
                  <span className="flex gap-2">
                    <span
                      className={`shrink-0 overflow-hidden rounded-md border border-line bg-[repeating-linear-gradient(45deg,#1b202c_0_6px,#232937_6px_12px)] ${
                        portrait ? "h-14 w-8" : "h-9 w-16"
                      }`}
                    >
                      {scene.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- τοπικά αρχεία, χωρίς βελτιστοποίηση
                        <img src={scene.imageUrl} alt="" className="h-full w-full object-cover" />
                      ) : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-1.5">
                        <span
                          className={`text-xs font-bold tabular-nums ${isSelected ? "text-accent" : "text-subtle"}`}
                        >
                          {number}
                        </span>
                        <span className="truncate text-xs font-semibold">
                          {getSceneTitle(scene)}
                        </span>
                      </span>
                      <span
                        className="block text-[11px] text-muted tabular-nums"
                        data-time-range
                      >
                        {formatTimeRange(timing)}
                      </span>
                      <span
                        className="block text-[11px] text-subtle tabular-nums"
                        title={SOURCE_HINT[timing.source]}
                      >
                        {formatSceneSeconds(timing)}
                      </span>
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1">
                    <span
                      className={`rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-semibold ${
                        scene.imageUrl ? "bg-ok/12 text-green-300" : "bg-danger/14 text-red-300"
                      }`}
                    >
                      {scene.imageUrl ? "Εικόνα ✓" : "Χωρίς εικόνα"}
                    </span>
                    <span
                      className={`rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-semibold ${audioTone}`}
                      data-audio-state={audio}
                    >
                      {audioLabel}
                      {audio === "ready" && audioSeconds
                        ? ` ${audioSeconds.toLocaleString("el-GR", { maximumFractionDigits: 1 })}″`
                        : ""}
                    </span>
                    {overrides.length > 0 ? (
                      <span
                        className="rounded-[5px] bg-accent/14 px-1.5 py-0.5 text-[10.5px] font-semibold text-accent"
                        data-custom-effects={overrides.join(" ")}
                        title={`Δικά της εφέ: ${overrides
                          .map((axis) => `${EFFECT_AXIS_LABELS[axis]}: ${effectLabel(axis, scene.effects![axis]!)}`)
                          .join(" · ")}`}
                      >
                        ✦ Εφέ
                      </span>
                    ) : null}
                  </span>
                  {getSpokenText(scene) ? (
                    <span className="truncate text-[10.5px] text-muted" data-voice>
                      🎙 {shortVoiceName(voice.voiceId, voices)}
                      {voice.source === "scene" ? " (σκηνής)" : ""}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {selected ? (
        <SceneEffectsPanel
          key={selected.id}
          scene={selected}
          index={selectedIndex}
          episode={episode}
          dispatch={dispatch}
        />
      ) : null}
      {scenes.some(
        (scene) => getTimelineAudioState(scene, episode, preset, rules) === "other-voice",
      ) ? (
        <p className="flex items-center gap-1.5 text-[11px] text-amber-300">
          <TriangleAlert className="size-3.5" aria-hidden />
          «Άλλη φωνή»: πάτα τη σκηνή και «Regenerate φωνής», ή «Επαναδημιουργία ήχου σε όλες τις
          σκηνές» στην καρτέλα Ήχος.
        </p>
      ) : null}
    </section>
  );
};
