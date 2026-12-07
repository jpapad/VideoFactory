import { Player, type PlayerRef } from "@remotion/player";
import { Clapperboard } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  resolveEpisodeLook,
  SUBTITLE_STYLE_INFO,
  VISUAL_EFFECT_LABELS,
} from "@/lib/episode-look";
import { getAudioStatus, getSceneTitle, getSpokenText } from "@/lib/scene";
import { findMatchingStylePack } from "@/lib/scene-effects";
import type { TimelineEntry } from "@/lib/timing";
import {
  BRAND_CLIP_LABELS,
  getBrandClipsLayout,
  type BrandClipsProps,
} from "@/lib/brand-clips";
import { EpisodeComposition } from "@/remotion/EpisodeComposition";
import type { ChannelPreset, Episode } from "@/types/episode";
import type { PronunciationRule } from "@/types/pronunciation";
import { formatClock } from "./SceneList";

/** Το μικρότερο πλάτος του Player, όταν ο χώρος του stage δεν έχει ακόμη μετρηθεί ή είναι μικρός. */
const MIN_PLAYER_WIDTH = 240;

const AUDIO_COLORS = {
  ready: "bg-ok/70",
  stale: "bg-warn",
  missing: "bg-danger/70",
  none: "bg-white/10",
} as const;

const AUDIO_LABELS = {
  ready: "έτοιμος ήχος",
  stale: "παλιός ήχος",
  missing: "χωρίς ήχο",
  none: "χωρίς κείμενο",
} as const;

/** Το κέντρο του Studio: ο Player με τις πληροφορίες εμφάνισης και το timeline από κάτω. */
export const PreviewPanel = ({
  episode,
  preset,
  timeline,
  brandClips,
  playerRef,
  rules,
  selectedSceneId,
  onSeek,
}: {
  episode: Episode;
  preset: ChannelPreset;
  timeline: TimelineEntry[];
  /** Intro/Outro βίντεο που παίζουν (ενεργά και υπάρχοντα). */
  brandClips?: BrandClipsProps;
  playerRef: RefObject<PlayerRef | null>;
  rules: readonly PronunciationRule[] | null;
  selectedSceneId: string | null;
  onSeek: (sceneId: string) => void;
}) => {
  const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
  // Ο Player γεμίζει όσο χώρο έχει το stage, χωρίς να ξεπερνά πλάτος ή ύψος: μετριέται,
  // ώστε να μην εξαρτάται από το πόσες γραμμές πιάνει το header.
  const stageRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setStage({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const inputProps = useMemo(
    () => (brandClips ? { episode, preset, brandClips } : { episode, preset }),
    [episode, preset, brandClips],
  );
  const look = resolveEpisodeLook(episode, preset);
  const isEmpty = timeline.length === 0;
  // Με Intro/Outro οι σκηνές μετατοπίζονται κατά introFrames· οι διάρκειές τους μένουν ίδιες.
  const layout = getBrandClipsLayout(episode, preset.fps, brandClips);
  const { introFrames, totalFrames } = layout;

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const update = (compositionFrame: number) => {
      const frame = compositionFrame - introFrames;
      const active =
        frame < 0 || frame >= layout.mainFrames
          ? undefined
          : timeline.findLast((entry) => frame >= entry.from);
      setActiveSceneId(active?.scene.id ?? null);
    };
    const onFrame = (event: { detail: { frame: number } }) =>
      update(event.detail.frame);
    player.addEventListener("frameupdate", onFrame);
    player.addEventListener("seeked", onFrame);
    update(player.getCurrentFrame());
    return () => {
      player.removeEventListener("frameupdate", onFrame);
      player.removeEventListener("seeked", onFrame);
    };
  }, [playerRef, timeline, introFrames, layout.mainFrames]);

  const ratio = preset.width / preset.height;
  // Στο layout μίας στήλης (κινητό) το stage δεν έχει σταθερό ύψος: εκεί μετρά μόνο το πλάτος.
  const playerWidth = stage
    ? Math.max(
        MIN_PLAYER_WIDTH,
        Math.min(
          stage.width,
          stage.height > 0 && window.matchMedia("(min-width: 64rem)").matches
            ? stage.height * ratio
            : window.innerHeight * 0.7 * ratio,
        ),
      )
    : "100%";
  const chip =
    "rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs text-muted";

  return (
    <section
      aria-label="Προεπισκόπηση και timeline"
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-white/6 px-4 py-2.5">
        <span className="rounded-lg bg-accent px-2.5 py-1.5 text-xs font-bold text-ground">
          {preset.aspectRatio}
        </span>
        <span className={chip}>
          Υπότιτλοι:{" "}
          <strong className="font-semibold text-ink">
            {SUBTITLE_STYLE_INFO[look.subtitleStyle].name}
          </strong>
        </span>
        <span className={chip}>
          Εφέ:{" "}
          <strong className="font-semibold text-ink">
            {VISUAL_EFFECT_LABELS[look.visualEffect].split(" (")[0]}
          </strong>
        </span>
        {episode.effects ? (
          <span className={chip} data-effects-chip>
            Style Pack:{" "}
            <strong className="font-semibold text-ink">
              {findMatchingStylePack(episode.effects)?.name ?? "Προσαρμοσμένο"}
            </strong>
          </span>
        ) : null}
        {brandClips ? (
          <span className={chip} data-brand-clips-chip>
            <strong className="font-semibold text-ink">
              {[brandClips.intro ? "Intro" : null, brandClips.outro ? "Outro" : null]
                .filter(Boolean)
                .join(" + ")}
            </strong>{" "}
            βίντεο
          </span>
        ) : null}
        <span className="ml-auto text-xs text-subtle tabular-nums">
          {preset.width}×{preset.height} · {preset.fps} fps ·{" "}
          {formatClock(totalFrames / preset.fps)}
        </span>
      </div>

      <div
        ref={stageRef}
        className="flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_50%_40%,#151a24_0%,#0d0f14_70%)] p-4"
      >
        {isEmpty ? (
          <div className="flex aspect-video w-full max-w-xl flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line-strong text-muted">
            <Clapperboard className="size-8" aria-hidden />
            <p className="text-sm">Πρόσθεσε μια σκηνή για να δεις προεπισκόπηση.</p>
          </div>
        ) : (
          <Player
            ref={playerRef}
            component={EpisodeComposition}
            inputProps={inputProps}
            durationInFrames={totalFrames}
            compositionWidth={preset.width}
            compositionHeight={preset.height}
            fps={preset.fps}
            controls
            acknowledgeRemotionLicense
            style={{
              width: playerWidth,
              aspectRatio: `${preset.width} / ${preset.height}`,
              borderRadius: "0.875rem",
              overflow: "hidden",
              boxShadow:
                "0 30px 80px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.08)",
            }}
          />
        )}
      </div>

      {isEmpty ? null : (
        <div
          aria-label="Timeline"
          className="space-y-1.5 border-t border-white/6 bg-panel px-4 pt-2.5 pb-3"
        >
          <div className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-[11px] text-muted">Σκηνές</span>
            <div className="flex min-w-0 flex-1 gap-[3px]">
            {brandClips?.intro ? (
              <ClipSegment
                kind="intro"
                frames={layout.introFrames}
                fps={preset.fps}
                onSeek={() => playerRef.current?.seekTo(0)}
              />
            ) : null}
            <ol
              aria-label="Σκηνές στο timeline"
              className="flex min-w-0 gap-[3px]"
              style={{ flexGrow: layout.mainFrames, flexBasis: 0 }}
            >
              {timeline.map(({ scene, durationInFrames }) => {
                const active = scene.id === activeSceneId;
                const selected = scene.id === selectedSceneId;
                const seconds = (durationInFrames / preset.fps).toFixed(1);
                return (
                  <li
                    key={scene.id}
                    className="min-w-0"
                    style={{ flexGrow: durationInFrames, flexBasis: 0 }}
                  >
                    <button
                      type="button"
                      aria-current={active}
                      aria-label={`Σκηνή ${scene.order + 1}: ${getSceneTitle(scene)}, ${seconds} δευτερόλεπτα`}
                      title={`${getSceneTitle(scene)} (${seconds} δευτ.)`}
                      onClick={() => onSeek(scene.id)}
                      className={`flex h-9 w-full items-center overflow-hidden rounded-md border px-2 text-[11px] font-semibold transition-colors duration-150 ${
                        active
                          ? "border-accent bg-accent/22 text-ink"
                          : selected
                            ? "border-accent/60 bg-raised text-ink"
                            : "border-line bg-raised text-muted hover:border-white/25 hover:text-ink"
                      }`}
                    >
                      <span className="tabular-nums">
                        {String(scene.order + 1).padStart(2, "0")}
                      </span>
                      <span className="ml-2 truncate">{scene.title}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {brandClips?.outro ? (
              <ClipSegment
                kind="outro"
                frames={layout.outroFrames}
                fps={preset.fps}
                onSeek={() => playerRef.current?.seekTo(layout.outroFrom)}
              />
            ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-[11px] text-muted">Αφήγηση</span>
            <div className="flex min-w-0 flex-1 gap-[3px]">
              {brandClips?.intro ? (
                <span aria-hidden style={{ flexGrow: layout.introFrames, flexBasis: 0 }} />
              ) : null}
              {timeline.map(({ scene, durationInFrames }) => {
                const status = getSpokenText(scene)
                  ? getAudioStatus(scene, rules)
                  : "none";
                return (
                  <span
                    key={scene.id}
                    title={`Σκηνή ${scene.order + 1}: ${AUDIO_LABELS[status]}`}
                    className={`h-2 rounded-full ${AUDIO_COLORS[status]}`}
                    style={{ flexGrow: durationInFrames, flexBasis: 0 }}
                  />
                );
              })}
              {brandClips?.outro ? (
                <span aria-hidden style={{ flexGrow: layout.outroFrames, flexBasis: 0 }} />
              ) : null}
            </div>
          </div>
          {episode.backgroundMusic ? (
            <div className="flex items-center gap-2">
              <span className="w-16 shrink-0 text-[11px] text-muted">Μουσική</span>
              <span className="min-w-0 flex-1 truncate rounded-md border border-info/30 bg-info/12 px-2 py-0.5 text-[11px] text-blue-300">
                {episode.backgroundMusic.name} · ducking
              </span>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
};

/** Ένα Intro/Outro βίντεο στο timeline, με πλάτος ανάλογο της διάρκειάς του. */
const ClipSegment = ({
  kind,
  frames,
  fps,
  onSeek,
}: {
  kind: "intro" | "outro";
  frames: number;
  fps: number;
  onSeek: () => void;
}) => {
  const seconds = (frames / fps).toFixed(1);
  return (
    <button
      type="button"
      data-timeline-clip={kind}
      aria-label={`${BRAND_CLIP_LABELS[kind]}, ${seconds} δευτερόλεπτα`}
      title={`${BRAND_CLIP_LABELS[kind]} (${seconds} δευτ.)`}
      onClick={onSeek}
      style={{ flexGrow: frames, flexBasis: 0 }}
      className="flex h-9 min-w-8 items-center justify-center overflow-hidden rounded-md border border-dashed border-line-strong bg-ground px-1.5 text-[11px] font-semibold text-muted transition-colors duration-150 hover:border-white/25 hover:text-ink"
    >
      <span className="truncate">{kind === "intro" ? "Intro" : "Outro"}</span>
    </button>
  );
};
