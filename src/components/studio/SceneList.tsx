import { FileText, Plus } from "lucide-react";
import { memo } from "react";
import { OVERLAY_CARD_LABELS } from "@/lib/overlay";
import {
  getAudioStatus,
  getSceneTitle,
  getSpokenText,
  MOTION_LABELS,
  type AudioStatus,
} from "@/lib/scene";
import type { TimelineEntry } from "@/lib/timing";
import type { ChannelPreset, Scene } from "@/types/episode";
import type { PronunciationRule } from "@/types/pronunciation";
import { HelpPopover } from "./HelpPopover";
import { Button } from "./ui";

/** Κατάσταση ενός pill: τι λέει και με τι χρώμα. Ποτέ μόνο χρώμα: πάντα και λέξη. */
type PillTone = "ok" | "warn" | "danger";

const PILL_TONES: Record<PillTone, string> = {
  ok: "bg-ok/12 text-green-300",
  warn: "bg-warn/14 text-amber-300",
  danger: "bg-danger/14 text-red-300",
};

const AUDIO_PILL: Record<AudioStatus, [string, PillTone]> = {
  ready: ["Ήχος ✓", "ok"],
  stale: ["Παλιός ήχος", "warn"],
  missing: ["Χωρίς ήχο", "danger"],
};

const Pill = ({ tone, children }: { tone: PillTone; children: string }) => (
  <span
    className={`rounded-[5px] px-1.5 py-0.5 text-[10.5px] font-semibold ${PILL_TONES[tone]}`}
  >
    {children}
  </span>
);

const formatSeconds = (seconds: number) =>
  `${seconds.toLocaleString("el-GR", { maximumFractionDigits: 1 })}″`;

export const formatClock = (seconds: number) => {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

/** Η κατάσταση της σκηνής για τα pills: ήχος (αν έχει τι να εκφωνήσει) και εικόνα. */
export function getSceneStatus(
  scene: Scene,
  rules: readonly PronunciationRule[] | null,
): { audio: AudioStatus | null; hasImage: boolean } {
  return {
    audio: getSpokenText(scene) ? getAudioStatus(scene, rules) : null,
    hasImage: Boolean(scene.imageUrl),
  };
}

const SceneListItem = memo(function SceneListItem({
  scene,
  seconds,
  portrait,
  selected,
  rules,
  onSelect,
}: {
  scene: Scene;
  seconds: number;
  portrait: boolean;
  selected: boolean;
  rules: readonly PronunciationRule[] | null;
  onSelect: (sceneId: string) => void;
}) {
  const status = getSceneStatus(scene, rules);
  const card = scene.overlayCard?.type;
  const number = String(scene.order + 1).padStart(2, "0");
  return (
    <li>
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        data-scene-item={scene.id}
        onClick={() => onSelect(scene.id)}
        className={`flex w-full gap-2.5 rounded-xl border p-2.5 text-left transition-colors duration-150 ${
          selected
            ? "border-accent bg-accent/7"
            : "border-line bg-raised hover:border-white/20"
        }`}
      >
        <span
          className={`shrink-0 overflow-hidden rounded-md border border-line bg-[repeating-linear-gradient(45deg,#1b202c_0_6px,#232937_6px_12px)] ${
            portrait ? "h-[78px] w-11" : "h-[50px] w-[88px]"
          }`}
        >
          {scene.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={scene.imageUrl}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : null}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-baseline gap-2">
            <span
              className={`text-xs font-bold tabular-nums ${selected ? "text-accent" : "text-subtle"}`}
            >
              {number}
            </span>
            <span className="truncate text-[13px] font-semibold">
              {getSceneTitle(scene)}
            </span>
            <span className="ml-auto shrink-0 text-[11px] text-subtle tabular-nums">
              {formatSeconds(seconds)}
            </span>
          </span>
          <span className="line-clamp-2 text-xs leading-snug text-muted">
            {scene.narrationText || "Χωρίς υπότιτλους"}
          </span>
          <span className="flex flex-wrap gap-1">
            {card ? (
              <span className="rounded-[5px] bg-white/6 px-1.5 py-0.5 text-[10.5px] font-semibold text-ink-2">
                {OVERLAY_CARD_LABELS[card].split(" (")[0]}
              </span>
            ) : null}
            <span className="rounded-[5px] border border-line px-1.5 py-0.5 text-[10.5px] text-muted">
              {MOTION_LABELS[scene.motionType]}
            </span>
            {status.audio ? (
              <Pill tone={AUDIO_PILL[status.audio][1]}>
                {AUDIO_PILL[status.audio][0]}
              </Pill>
            ) : null}
            <Pill tone={status.hasImage ? "ok" : "danger"}>
              {status.hasImage ? "Εικόνα ✓" : "Χωρίς εικόνα"}
            </Pill>
          </span>
        </span>
      </button>
    </li>
  );
});

/** Η αριστερή στήλη: όλες οι σκηνές με την κατάστασή τους, επιλογή και προσθήκη. */
export const SceneList = ({
  scenes,
  timeline,
  preset,
  rules,
  selectedId,
  onSelect,
  onAdd,
  onImportScript,
}: {
  scenes: readonly Scene[];
  timeline: readonly TimelineEntry[];
  preset: ChannelPreset;
  rules: readonly PronunciationRule[] | null;
  selectedId: string | null;
  onSelect: (sceneId: string) => void;
  onAdd: () => void;
  onImportScript: () => void;
}) => {
  const seconds = new Map(
    timeline.map((entry) => [entry.scene.id, entry.durationInFrames / preset.fps]),
  );
  const total = scenes.reduce((sum, scene) => sum + (seconds.get(scene.id) ?? 0), 0);
  const statuses = scenes.map((scene) => getSceneStatus(scene, rules));
  const ready = statuses.filter((s) => s.audio === "ready").length;
  const stale = statuses.filter((s) => s.audio === "stale").length;
  const noAudio = statuses.filter((s) => s.audio === "missing").length;
  const noImage = statuses.filter((s) => !s.hasImage).length;

  return (
    <section
      aria-labelledby="scenes-heading"
      className="flex min-h-0 flex-1 flex-col border-line bg-panel lg:border-r"
    >
      <div className="flex items-center justify-between gap-2 px-3.5 pt-3.5 pb-2">
        <div className="flex items-center gap-1.5">
          <h2 id="scenes-heading" className="overline text-ink-2">
            Σκηνές
          </h2>
          <span className="text-xs whitespace-nowrap text-subtle tabular-nums">
            {scenes.length} · {formatClock(total)}
          </span>
          <HelpPopover topic="scene-cards" />
        </div>
      </div>
      {scenes.length > 0 ? (
        <p className="flex flex-wrap gap-1.5 px-3.5 pb-2.5" aria-label="Σύνοψη κατάστασης">
          {ready > 0 ? <Pill tone="ok">{`${ready} έτοιμος ήχος`}</Pill> : null}
          {stale > 0 ? <Pill tone="warn">{`${stale} παλιός`}</Pill> : null}
          {noAudio > 0 ? <Pill tone="danger">{`${noAudio} χωρίς ήχο`}</Pill> : null}
          {noImage > 0 ? (
            <Pill tone="danger">{`${noImage} χωρίς εικόνα`}</Pill>
          ) : null}
        </p>
      ) : null}
      {scenes.length === 0 ? (
        <p className="mx-3 rounded-xl border border-dashed border-line-strong p-6 text-center text-sm text-muted">
          Το επεισόδιο δεν έχει σκηνές ακόμη. Πρόσθεσε μία ή φτιάξε επεισόδιο από
          ιδέα.
        </p>
      ) : (
        <ol className="relative flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2.5 pb-2.5">
          {scenes.map((scene) => (
            <SceneListItem
              key={scene.id}
              scene={scene}
              seconds={seconds.get(scene.id) ?? scene.durationInSeconds}
              portrait={preset.aspectRatio === "9:16"}
              selected={scene.id === selectedId}
              rules={rules}
              onSelect={onSelect}
            />
          ))}
        </ol>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-line p-3">
        <Button className="border-dashed" onClick={onAdd} title="Νέα σκηνή (N)">
          <Plus className="size-4" aria-hidden />
          Προσθήκη σκηνής
        </Button>
        <Button
          variant="ghost"
          onClick={onImportScript}
          title="Εισαγωγή Σεναρίου (Script → Σκηνές)"
        >
          <FileText className="size-4" aria-hidden />
          Σενάριο
        </Button>
      </div>
    </section>
  );
};
