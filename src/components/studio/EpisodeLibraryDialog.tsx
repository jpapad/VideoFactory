import {
  Copy,
  FolderOpen,
  LoaderCircle,
  Plus,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useState } from "react";
import { usePresets } from "@/hooks/usePresets";
import { fetchEpisodes } from "@/lib/api-client";
import {
  EPISODE_STATUS_LABELS,
  EPISODE_STATUSES,
  type EpisodeSummary,
} from "@/lib/episode-library";
import { formatClock } from "@/lib/timing";
import { findPreset } from "@/presets";
import type { EpisodeStatus, PresetId } from "@/types/episode";
import { Modal } from "./Modal";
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
  | { type: "create"; presetId: PresetId }
  | { type: "duplicate"; id: string }
  | { type: "delete"; episode: EpisodeSummary };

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
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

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
      (statusFilter === "all" || episode.status === statusFilter),
  );
  const newPresetId = presetFilter === "all" ? currentPresetId : presetFilter;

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
              onChange={(event) => setPresetFilter(event.target.value)}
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
            title={`Στο κανάλι «${findPreset(presets, newPresetId).name}»`}
            onClick={() =>
              void run("new", { type: "create", presetId: newPresetId })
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

        <ul className="space-y-2" aria-label="Επεισόδια">
          {visible.map((episode) => {
            const preset = findPreset(presets, episode.presetId);
            const current = episode.id === currentId;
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
                <div className="flex gap-1">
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
      </div>
    </Modal>
  );
};
