import {
  CircleCheck,
  Download,
  Film,
  LoaderCircle,
  TriangleAlert,
} from "lucide-react";
import { useExport } from "@/hooks/useExport";
import { usePronunciations } from "@/hooks/usePronunciations";
import type { RenderStage } from "@/lib/render-events";
import { countPreflightWarnings, runPreflight } from "@/lib/preflight";
import { formatClock } from "@/lib/timing";
import {
  BRAND_CLIP_LABELS,
  buildBrandClipsProps,
  getCompositionDurationInFrames,
  getMissingBrandClips,
  resolveBrandClipSettings,
  type BrandClipStatuses,
} from "@/lib/brand-clips";
import type { ChannelPreset, Episode } from "@/types/episode";
import { useEffect } from "react";
import { PreflightPanel } from "./PreflightPanel";
import { HelpPopover } from "./HelpPopover";
import { Button, Note } from "./ui";

const STAGE_LABELS: Record<RenderStage, string> = {
  browser: "Προετοιμασία του Chrome (την πρώτη φορά κατεβαίνει)",
  bundling: "Προετοιμασία της σύνθεσης",
  rendering: "Δημιουργία καρέ",
  encoding: "Ολοκλήρωση του MP4",
};

export const ExportPanel = ({
  episode,
  preset,
  brandClipStatuses = null,
  onJumpToScene,
  onExported,
}: {
  episode: Episode;
  preset: ChannelPreset;
  /** Ποια Intro/Outro βίντεο υπάρχουν στον δίσκο (null: δεν έχει ελεγχθεί). */
  brandClipStatuses?: BrandClipStatuses | null;
  onJumpToScene: (sceneId: string) => void;
  /** Το MP4 είναι έτοιμο: ο server το έχει ήδη γράψει στη βιβλιοθήκη. */
  onExported: (url: string) => void;
}) => {
  const { state, start, cancel } = useExport();
  const { rules } = usePronunciations();
  const isRunning = state.status === "running";
  const checks = runPreflight({ episode, preset, rules });
  const warnings = countPreflightWarnings(checks);
  const doneUrl = state.status === "done" ? state.result.url : null;
  useEffect(() => {
    if (doneUrl) onExported(doneUrl);
  }, [doneUrl, onExported]);
  // Με Intro/Outro: η διάρκεια όλου του MP4. Ένα ενεργό clip που λείπει δεν μετρά (παραλείπεται).
  const clipSettings = resolveBrandClipSettings(episode, preset);
  const missingClips = getMissingBrandClips(clipSettings, brandClipStatuses);
  const seconds =
    episode.scenes.length === 0
      ? 0
      : getCompositionDurationInFrames(
          episode,
          preset.fps,
          buildBrandClipsProps(clipSettings, brandClipStatuses, preset.fps),
        ) / preset.fps;

  return (
    <section
      aria-labelledby="export-heading"
      className="space-y-4 rounded-xl border border-line bg-panel p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 id="export-heading" className="font-extrabold">
              Εξαγωγή
            </h2>
            <HelpPopover topic="preflight-export" />
          </div>
          <p className="text-sm text-muted tabular-nums">
            {formatClock(seconds)}, {preset.width}×{preset.height}, {preset.fps}{" "}
            fps
          </p>
        </div>
        <div className="flex gap-2">
          {isRunning ? <Button onClick={cancel}>Ακύρωση</Button> : null}
          <Button
            data-export-button
            variant="primary"
            disabled={isRunning || episode.scenes.length === 0}
            title={
              warnings > 0
                ? "Το Pre-Flight QA βρήκε προειδοποιήσεις. Μπορείς να τις διορθώσεις ή να κάνεις εξαγωγή ούτως ή άλλως."
                : undefined
            }
            onClick={() => void start(episode)}
          >
            {isRunning ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
            ) : (
              <Film className="size-4" aria-hidden />
            )}
            {isRunning
              ? "Εξαγωγή…"
              : warnings > 0
                ? "Export Anyway"
                : "Export MP4"}
          </Button>
        </div>
      </div>

      {missingClips.length > 0 ? (
        <div data-brand-clips-warning>
          <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
            {missingClips.map((kind) => BRAND_CLIP_LABELS[kind]).join(" και ")}: λείπει το
            αρχείο στο public/assets/brand/. Το MP4 βγαίνει χωρίς αυτό· οι σκηνές δεν αλλάζουν.
          </Note>
        </div>
      ) : null}

      {state.status === "running" ? (
        <div className="space-y-1.5">
          <div className="flex justify-between gap-3 text-sm">
            <span role="status">{STAGE_LABELS[state.stage]}</span>
            <span className="text-muted tabular-nums">
              {Math.round(state.progress * 100)}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Πρόοδος εξαγωγής"
            aria-valuenow={Math.round(state.progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-2 overflow-hidden rounded-full bg-raised"
          >
            <div
              className="h-full origin-left rounded-full bg-accent transition-transform duration-200"
              style={{ transform: `scaleX(${state.progress})` }}
            />
          </div>
        </div>
      ) : null}

      {state.status === "done" ? (
        <div className="space-y-3 rounded-lg border border-line-strong bg-raised p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Note tone="ok" icon={<CircleCheck aria-hidden />}>
              Έτοιμο: {formatClock(state.result.durationInSeconds)},{" "}
              {(state.result.sizeInBytes / 1024 / 1024).toFixed(1)} MB
            </Note>
            <a
              href={state.result.url}
              download={state.result.fileName}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-ink px-4 text-sm font-bold text-ground transition duration-150 hover:brightness-90"
            >
              <Download className="size-4" aria-hidden />
              Λήψη MP4
            </a>
          </div>
          {state.episode !== episode ? (
            <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
              Το επεισόδιο άλλαξε μετά την εξαγωγή. Κάνε νέα εξαγωγή για να
              περάσουν οι αλλαγές.
            </Note>
          ) : null}
        </div>
      ) : null}

      {state.status === "error" ? (
        <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
          {state.message}
        </Note>
      ) : null}

      {episode.scenes.length > 0 && !isRunning ? (
        <PreflightPanel checks={checks} onJumpToScene={onJumpToScene} />
      ) : null}
    </section>
  );
};
