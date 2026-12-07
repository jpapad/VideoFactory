import {
  Copy,
  FileArchive,
  FolderInput,
  FolderOpen,
  LoaderCircle,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { usePresets } from "@/hooks/usePresets";
import { useSeries } from "@/hooks/useSeries";
import { fetchEpisodes } from "@/lib/api-client";
import {
  EPISODE_STATUS_LABELS,
  EPISODE_STATUSES,
  type EpisodeSummary,
} from "@/lib/episode-library";
import {
  findEpisodeSeries,
  groupBySeries,
  matchesSeriesFilter,
  readActiveSeries,
  seriesForChannel,
  writeActiveSeries,
  type SeriesFilter,
} from "@/lib/series";
import { formatClock } from "@/lib/timing";
import { findPreset } from "@/presets";
import type { EpisodeStatus, PresetId, Series } from "@/types/episode";
import { Modal } from "./Modal";
import { SeriesField, SeriesManager } from "./SeriesField";
import { Button, FieldLabel, Note } from "./ui";

const STATUS_STYLES: Record<EpisodeStatus, string> = {
  draft: "border-line-strong text-muted",
  "audio-ready": "border-warn/60 text-warn",
  exported: "border-ok/60 text-ok",
};

export const StatusBadge = ({ status }: { status: EpisodeStatus }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-bold ${STATUS_STYLES[status]}`}
  >
    {EPISODE_STATUS_LABELS[status]}
  </span>
);

function formatUpdated(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("el-GR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export type LibraryAction =
  | { type: "open"; id: string }
  | { type: "create"; presetId: PresetId; seriesId?: string }
  /** Αλλαγή σειράς ενός επεισοδίου· undefined = χωρίς σειρά. */
  | { type: "set-series"; id: string; seriesId: string | undefined }
  /** Μια σειρά διαγράφηκε (τα επεισόδιά της έμειναν χωρίς σειρά). */
  | { type: "series-deleted"; seriesId: string }
  | { type: "duplicate"; id: string }
  | { type: "delete"; episode: EpisodeSummary }
  /** Άνοιγμα Φακέλου Έργου (ή .zip του) ως νέο επεισόδιο. */
  | { type: "import-folder"; files: { file: File; path: string }[] };

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Σε ποια σειρά μπαίνει ένα νέο επεισόδιο: στη σειρά του φίλτρου, αν έχει διαλεχτεί μία· με
 * «Χωρίς σειρά», σε καμία· αλλιώς στην ενεργή σειρά του καναλιού (η τελευταία που διάλεξες).
 */
export function seriesForNewEpisode(
  filter: SeriesFilter,
  active: string | undefined,
  channelSeries: readonly Series[],
): string | undefined {
  if (filter === "none") return undefined;
  const wanted = filter === "all" ? active : filter;
  return channelSeries.some((series) => series.id === wanted) ? wanted : undefined;
}

/** Τα αρχεία που διάλεξε ο χρήστης, με τη σχετική διαδρομή τους μέσα στον φάκελο. */
export function filesWithPaths(list: FileList | readonly File[]): { file: File; path: string }[] {
  return Array.from(list)
    .filter((file) => !/(^|\/)\.DS_Store$|(^|\/)Thumbs\.db$/i.test(file.webkitRelativePath || file.name))
    .map((file) => ({ file, path: file.webkitRelativePath || file.name }));
}

/** Όλα τα επεισόδια του δίσκου, με φίλτρα ανά κανάλι και κατάσταση. */
export const EpisodeLibraryDialog = ({
  open,
  onClose,
  currentId,
  currentPresetId,
  beforeLoad,
  onAction,
}: {
  open: boolean;
  onClose: () => void;
  currentId: string;
  currentPresetId: PresetId;
  /** Αποθηκεύει πρώτα το ανοιχτό επεισόδιο, ώστε η λίστα να δείχνει τις τελευταίες αλλαγές. */
  beforeLoad: () => Promise<void>;
  onAction: (action: LibraryAction) => Promise<string | void>;
}) => {
  const { presets } = usePresets();
  const [episodes, setEpisodes] = useState<EpisodeSummary[] | null>(null);
  const [broken, setBroken] = useState<{ file: string; error: string }[]>([]);
  const [presetFilter, setPresetFilter] = useState<PresetId | "all">("all");
  const [statusFilter, setStatusFilter] = useState<EpisodeStatus | "all">("all");
  const [seriesFilter, setSeriesFilter] = useState<SeriesFilter>("all");
  const [managing, setManaging] = useState(false);
  const { all: allSeries } = useSeries();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const folderInput = useRef<HTMLInputElement>(null);
  const zipInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    beforeLoad()
      .catch(() => undefined)
      .then(fetchEpisodes)
      .then(
        (result) => {
          if (cancelled) return;
          setEpisodes(result.episodes);
          setBroken(result.errors);
        },
        (cause: unknown) => {
          if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
        },
      );
    return () => {
      cancelled = true;
    };
  }, [open, reloadKey, beforeLoad]);

  const run = async (key: string, action: LibraryAction) => {
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const note = await onAction(action);
      if (note) setMessage(note);
      if (action.type === "set-series") {
        setEpisodes((current) =>
          (current ?? []).map((item) => {
            if (item.id !== action.id) return item;
            const { seriesId: _previous, ...rest } = item;
            void _previous;
            return action.seriesId ? { ...rest, seriesId: action.seriesId } : rest;
          }),
        );
      }
      if (action.type === "delete" || action.type === "duplicate") {
        setReloadKey((value) => value + 1);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  };

  const visible = (episodes ?? []).filter(
    (episode) =>
      (presetFilter === "all" || episode.presetId === presetFilter) &&
      (statusFilter === "all" || episode.status === statusFilter) &&
      (presetFilter === "all" || matchesSeriesFilter(episode, seriesFilter, allSeries)),
  );
  const newPresetId = presetFilter === "all" ? currentPresetId : presetFilter;
  const channelSeries = presetFilter === "all" ? [] : seriesForChannel(allSeries, presetFilter);
  const newSeriesId = seriesForNewEpisode(
    presetFilter === "all" ? "all" : seriesFilter,
    readActiveSeries(storage(), newPresetId),
    seriesForChannel(allSeries, newPresetId),
  );
  const newSeries = allSeries.find((series) => series.id === newSeriesId);
  // Ομαδοποίηση ανά σειρά όταν βλέπεις ένα κανάλι με όλες τις σειρές του.
  const grouped =
    presetFilter !== "all" && seriesFilter === "all" && channelSeries.length > 0
      ? groupBySeries(visible, channelSeries)
      : [{ series: null, items: visible }];
  const seriesCounts = Object.fromEntries(
    channelSeries.map((series) => [
      series.id,
      (episodes ?? []).filter((episode) => findEpisodeSeries(allSeries, episode)?.id === series.id).length,
    ]),
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Βιβλιοθήκη Επεισοδίων"
      help="episode-library"
      description="Κάθε επεισόδιο αποθηκεύεται στο data/episodes/ με τα δικά του αρχεία ήχου, εικόνων και εξαγωγών."
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <FieldLabel htmlFor="library-preset">Κανάλι</FieldLabel>
            <select
              id="library-preset"
              className="field min-h-11"
              value={presetFilter}
              onChange={(event) => {
                setPresetFilter(event.target.value);
                setSeriesFilter("all");
              }}
            >
              <option value="all">Όλα τα κανάλια</option>
              {presets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="library-status">Κατάσταση</FieldLabel>
            <select
              id="library-status"
              className="field min-h-11"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value as EpisodeStatus | "all")
              }
            >
              <option value="all">Όλες</option>
              {EPISODE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {EPISODE_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </div>
          <Button
            variant="primary"
            disabled={busy !== null}
            title={`Στο κανάλι «${findPreset(presets, newPresetId).name}»${newSeries ? `, στη σειρά «${newSeries.name}»` : ""}`}
            onClick={() =>
              void run("new", {
                type: "create",
                presetId: newPresetId,
                ...(newSeriesId ? { seriesId: newSeriesId } : {}),
              })
            }
          >
            {busy === "new" ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
            ) : (
              <Plus className="size-4" aria-hidden />
            )}
            Νέο Επεισόδιο
          </Button>
        </div>

        {presetFilter !== "all" ? (
          <div className="space-y-2 rounded-xl border border-line p-3" data-library-series>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
              <div>
                <FieldLabel htmlFor="library-series" hint="μόνο του επιλεγμένου καναλιού">
                  Σειρά
                </FieldLabel>
                <select
                  id="library-series"
                  className="field min-h-11"
                  value={seriesFilter}
                  onChange={(event) => {
                    const next = event.target.value;
                    setSeriesFilter(next);
                    // Η σειρά που κοιτάς γίνεται η ενεργή: εκεί μπαίνει το «Νέο Επεισόδιο».
                    if (next !== "all") {
                      writeActiveSeries(storage(), presetFilter, next === "none" ? undefined : next);
                    }
                  }}
                >
                  <option value="all">Όλες οι σειρές (ομαδοποίηση)</option>
                  <option value="none">Χωρίς σειρά</option>
                  {channelSeries.map((series) => (
                    <option key={series.id} value={series.id}>
                      {series.name}
                    </option>
                  ))}
                </select>
              </div>
              <Button
                variant="ghost"
                aria-expanded={managing}
                onClick={() => setManaging((value) => !value)}
              >
                {managing ? "Κλείσιμο" : "Διαχείριση σειρών"}
              </Button>
            </div>
            {managing ? (
              <div className="space-y-2">
                <SeriesField
                  id="library-new-series"
                  label="Νέα σειρά στο κανάλι"
                  channelId={presetFilter}
                  value={undefined}
                  onChange={(seriesId) => {
                    if (!seriesId) return;
                    setSeriesFilter(seriesId);
                    writeActiveSeries(storage(), presetFilter, seriesId);
                  }}
                />
                <SeriesManager
                  channelId={presetFilter}
                  counts={seriesCounts}
                  onDeleted={(deleted, updated) => {
                    if (seriesFilter === deleted.id) setSeriesFilter("all");
                    setEpisodes((current) =>
                      (current ?? []).map((item) => {
                        if (item.seriesId !== deleted.id) return item;
                        const { seriesId: _previous, ...rest } = item;
                        void _previous;
                        return rest;
                      }),
                    );
                    void onAction({ type: "series-deleted", seriesId: deleted.id });
                    setMessage(
                      `Διαγράφηκε η σειρά «${deleted.name}». ${updated === 1 ? "1 επεισόδιο έμεινε" : `${updated} επεισόδια έμειναν`} χωρίς σειρά.`,
                    );
                  }}
                />
              </div>
            ) : null}
          </div>
        ) : null}

        <div
          className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line-strong p-3"
          data-project-import
        >
          <span className="mr-auto text-sm text-muted">
            Έργο από «Export Φακέλου Έργου»: ανοίγει ως νέο επεισόδιο.
          </span>
          <Button
            disabled={busy !== null}
            onClick={() => folderInput.current?.click()}
          >
            {busy === "import" ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
            ) : (
              <FolderInput className="size-4" aria-hidden />
            )}
            Άνοιγμα Φακέλου Έργου
          </Button>
          <Button
            variant="ghost"
            disabled={busy !== null}
            onClick={() => zipInput.current?.click()}
          >
            <FileArchive className="size-4" aria-hidden />
            .zip
          </Button>
          <input
            ref={(element) => {
              folderInput.current = element;
              // Επιλογή ολόκληρου φακέλου (Chrome, Edge, Safari, Firefox).
              element?.setAttribute("webkitdirectory", "");
            }}
            type="file"
            multiple
            hidden
            aria-label="Φάκελος έργου"
            onChange={(event) => {
              const files = filesWithPaths(event.target.files ?? []);
              event.target.value = "";
              if (files.length > 0) void run("import", { type: "import-folder", files });
            }}
          />
          <input
            ref={zipInput}
            type="file"
            accept=".zip,application/zip"
            hidden
            aria-label="Φάκελος έργου (.zip)"
            onChange={(event) => {
              const files = filesWithPaths(event.target.files ?? []);
              event.target.value = "";
              if (files.length > 0) void run("import", { type: "import-folder", files });
            }}
          />
        </div>

        {message ? <Note tone="ok">{message}</Note> : null}
        {error ? (
          <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
            {error}
          </Note>
        ) : null}
        {broken.length > 0 ? (
          <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
            {broken.length === 1 ? "Ένα αρχείο" : `${broken.length} αρχεία`} στο
            data/episodes/ δεν διαβάζονται και δεν εμφανίζονται:{" "}
            {broken.map((item) => item.file).join(", ")}. Δεν σβήστηκαν.
          </Note>
        ) : null}

        {episodes === null && !error ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            Φόρτωση…
          </p>
        ) : null}
        {episodes !== null && visible.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line-strong p-6 text-center text-sm text-muted">
            Κανένα επεισόδιο με αυτά τα φίλτρα.
          </p>
        ) : null}

        {grouped.map((group) => (
        <section
          key={group.series?.id ?? "none"}
          className="space-y-2"
          data-series-group={grouped.length > 1 || group.series ? (group.series?.id ?? "none") : undefined}
        >
        {grouped.length > 1 || group.series ? (
          <h3 className="flex items-baseline gap-2 text-sm font-bold">
            {group.series?.name ?? "Χωρίς σειρά"}
            <span className="text-xs font-normal text-muted tabular-nums">
              {group.items.length}
            </span>
          </h3>
        ) : null}
        <ul className="space-y-2" aria-label={group.series ? `Επεισόδια: ${group.series.name}` : "Επεισόδια"}>
          {group.items.map((episode) => {
            const preset = findPreset(presets, episode.presetId);
            const current = episode.id === currentId;
            const episodeSeries = findEpisodeSeries(allSeries, episode);
            const rowSeries = seriesForChannel(allSeries, episode.presetId);
            return (
              <li
                key={episode.id}
                data-episode-id={episode.id}
                className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${
                  current ? "border-accent bg-ground" : "border-line"
                }`}
              >
                <div
                  aria-hidden
                  className="flex aspect-video w-28 shrink-0 items-center justify-center overflow-hidden rounded-md border border-line"
                  style={{ backgroundColor: preset.theme.backgroundColor }}
                >
                  {episode.previewImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- τοπικά αρχεία, χωρίς βελτιστοποίηση
                    <img
                      src={episode.previewImageUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span
                      className="h-1 w-10 rounded-full"
                      style={{ backgroundColor: preset.theme.accentColor }}
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-bold break-words">
                      {episode.title || "Χωρίς τίτλο"}
                    </span>
                    <StatusBadge status={episode.status} />
                    {current ? (
                      <span className="text-xs font-bold text-accent">Ανοιχτό</span>
                    ) : null}
                    {episodeSeries ? (
                      <span
                        className="rounded-full border border-info/40 px-2 py-0.5 text-xs text-blue-300"
                        data-episode-series={episodeSeries.id}
                      >
                        {episodeSeries.name}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted">
                    {preset.name} · {episode.sceneCount} σκηνές ·{" "}
                    <span className="tabular-nums">
                      {formatClock(episode.durationInSeconds)}
                    </span>
                    {episode.updatedAt
                      ? ` · ${formatUpdated(episode.updatedAt)}`
                      : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1">
                  {rowSeries.length > 0 ? (
                    <>
                      <label htmlFor={`series-of-${episode.id}`} className="sr-only">
                        Σειρά: {episode.title || "Χωρίς τίτλο"}
                      </label>
                      <select
                        id={`series-of-${episode.id}`}
                        className="field min-h-11 max-w-40 text-sm"
                        disabled={busy !== null}
                        value={episodeSeries?.id ?? ""}
                        onChange={(event) =>
                          void run(`series-${episode.id}`, {
                            type: "set-series",
                            id: episode.id,
                            seriesId: event.target.value || undefined,
                          })
                        }
                      >
                        <option value="">Χωρίς σειρά</option>
                        {rowSeries.map((series) => (
                          <option key={series.id} value={series.id}>
                            {series.name}
                          </option>
                        ))}
                      </select>
                    </>
                  ) : null}
                  <Button
                    disabled={busy !== null || current}
                    onClick={() =>
                      void run(`open-${episode.id}`, { type: "open", id: episode.id })
                    }
                  >
                    <FolderOpen className="size-4" aria-hidden />
                    Άνοιγμα
                  </Button>
                  <Button
                    disabled={busy !== null}
                    title="Νέο επεισόδιο με το ίδιο σενάριο, ρυθμίσεις και αντίγραφα των αρχείων"
                    aria-label={`Duplicate: ${episode.title || "Χωρίς τίτλο"}`}
                    onClick={() =>
                      void run(`dup-${episode.id}`, {
                        type: "duplicate",
                        id: episode.id,
                      })
                    }
                  >
                    {busy === `dup-${episode.id}` ? (
                      <LoaderCircle className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Copy className="size-4" aria-hidden />
                    )}
                    <span className="max-sm:sr-only">Duplicate</span>
                  </Button>
                  <Button
                    disabled={busy !== null}
                    className="hover:text-danger"
                    aria-label={`Διαγραφή: ${episode.title || "Χωρίς τίτλο"}`}
                    title="Διαγραφή"
                    onClick={() => {
                      if (
                        window.confirm(
                          `Να διαγραφεί οριστικά το «${episode.title || "Χωρίς τίτλο"}»;\n\nΣβήνονται και ο ήχος, οι εικόνες, το MP4 και το thumbnail του, εκτός από όσα χρησιμοποιεί κι άλλο επεισόδιο.`,
                        )
                      ) {
                        void run(`del-${episode.id}`, { type: "delete", episode });
                      }
                    }}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
        </section>
        ))}
      </div>
    </Modal>
  );
};
