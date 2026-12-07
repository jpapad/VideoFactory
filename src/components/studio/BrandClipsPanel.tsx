import { CircleCheck, Clapperboard, RefreshCw, TriangleAlert } from "lucide-react";
import type { Dispatch } from "react";
import {
  BRAND_CLIP_KINDS,
  BRAND_CLIP_LABELS,
  BRAND_CLIPS_FOLDER,
  resolveBrandClipSettings,
  type BrandClipKind,
  type BrandClipStatuses,
} from "@/lib/brand-clips";
import type { EpisodeAction } from "@/lib/episode-reducer";
import type { ChannelPreset, Episode } from "@/types/episode";
import { HelpPopover } from "./HelpPopover";
import { Button } from "./ui";

const toValue = (value: boolean | undefined) =>
  value === undefined ? "" : value ? "on" : "off";

const formatSeconds = (seconds: number) =>
  `${seconds.toFixed(seconds < 10 ? 1 : 0).replace(".", ",")} δλ`;

/** Η κατάσταση του αρχείου ενός clip: υπάρχει (με διάρκεια), λείπει, ή δεν έχει ελεγχθεί ακόμη. */
const ClipFileStatus = ({
  kind,
  enabled,
  statuses,
}: {
  kind: BrandClipKind;
  enabled: boolean;
  statuses: BrandClipStatuses | null;
}) => {
  const status = statuses?.[kind];
  if (!status) {
    return <p className="text-xs text-subtle">Έλεγχος αρχείου…</p>;
  }
  if (status.available) {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted" data-brand-clip-file={kind}>
        <CircleCheck className="size-3.5 shrink-0 text-ok" aria-hidden />
        {status.fileName} · {formatSeconds(status.durationInSeconds ?? 0)}
        {enabled ? "" : " · δεν μπαίνει σε αυτό το επεισόδιο"}
      </p>
    );
  }
  return (
    <p
      role={enabled ? "alert" : undefined}
      data-brand-clip-missing={kind}
      className={`flex items-start gap-1.5 text-xs ${enabled ? "font-semibold text-warn" : "text-subtle"}`}
    >
      <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
      <span>
        {status.problem ?? `Λείπει το ${BRAND_CLIPS_FOLDER}/${status.fileName}.`}
        {enabled ? " Το βίντεο βγαίνει χωρίς αυτό." : ""}
      </span>
    </p>
  );
};

/**
 * Intro/Outro βίντεο του επεισοδίου, από σταθερά αρχεία του project. Κάθε clip: όπως το κανάλι,
 * ναι ή όχι. Ένα ενεργό clip που λείπει από τον δίσκο παραλείπεται, με σαφή ένδειξη εδώ.
 */
export const BrandClipsPanel = ({
  episode,
  preset,
  statuses,
  onRefresh,
  dispatch,
}: {
  episode: Episode;
  preset: ChannelPreset;
  statuses: BrandClipStatuses | null;
  onRefresh: () => void;
  dispatch: Dispatch<EpisodeAction>;
}) => {
  const settings = resolveBrandClipSettings(episode, preset);
  return (
    <section
      aria-labelledby="brand-clips-heading"
      data-brand-clips-panel
      className="space-y-3 rounded-xl border border-line bg-panel p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 id="brand-clips-heading" className="flex items-center gap-2 text-sm font-bold">
            <Clapperboard className="size-4 text-accent" aria-hidden />
            Intro & Outro βίντεο
          </h2>
          <HelpPopover topic="video-style" />
        </div>
        <Button variant="ghost" className="min-h-9 px-2 text-xs" onClick={onRefresh}>
          <RefreshCw className="size-3.5" aria-hidden />
          Έλεγχος αρχείων
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {BRAND_CLIP_KINDS.map((kind) => {
          const channelDefault = preset.brandClips?.[kind] === true;
          return (
            <div key={kind} className="min-w-0 space-y-1.5">
              <label htmlFor={`brand-clip-${kind}`} className="block text-sm font-bold">
                {BRAND_CLIP_LABELS[kind]}
              </label>
              <select
                id={`brand-clip-${kind}`}
                data-brand-clip-select={kind}
                className="field min-h-11"
                value={toValue(episode.brandClips?.[kind])}
                onChange={(event) =>
                  dispatch({
                    type: "set-brand-clip",
                    kind,
                    value: event.target.value === "" ? undefined : event.target.value === "on",
                  })
                }
              >
                <option value="">
                  Όπως το κανάλι ({channelDefault ? "ναι" : "όχι"})
                </option>
                <option value="on">Ναι, σε αυτό το επεισόδιο</option>
                <option value="off">Όχι, σε αυτό το επεισόδιο</option>
              </select>
              <ClipFileStatus kind={kind} enabled={settings[kind].enabled} statuses={statuses} />
            </div>
          );
        })}
      </div>

      <p className="text-xs leading-normal text-muted">
        Βάλε τα αρχεία στο <code>{BRAND_CLIPS_FOLDER}/</code> ως <code>intro.mp4</code> και{" "}
        <code>outro.mp4</code> (ή <code>intro-9x16.mp4</code> για κάθετα κανάλια). Παίζουν πριν
        την πρώτη και μετά την τελευταία σκηνή, με τον δικό τους ήχο· οι σκηνές, οι υπότιτλοι
        και η μουσική κρατούν τους ίδιους χρονισμούς. Η κάρτα κλεισίματος (Outro κάρτα) είναι
        άλλη ρύθμιση και μένει όπως είναι.
      </p>
    </section>
  );
};
