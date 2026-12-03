import {
  Globe,
  HardDrive,
  LoaderCircle,
  RefreshCw,
  Search,
  TriangleAlert,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  fetchMusicLibrary,
  libraryPreviewUrl,
  searchOnlineMusic,
  selectPoolTrack,
} from "@/lib/api-client";
import {
  MUSIC_LIBRARY_CATEGORIES,
  MUSIC_LIBRARY_LABELS,
  type LibraryTrack,
  type MusicLibraryCategory,
  type MusicTrack,
  type OnlineTrack,
} from "@/lib/music";
import { formatClock } from "@/lib/timing";
import { isBuiltInPresetId, MUSIC_LIBRARY_BY_PRESET } from "@/presets";
import type { ChannelPreset } from "@/types/episode";
import { Button, FieldLabel, IconButton, Note } from "./ui";

type Source = "library" | "online";

function defaultCategory(preset: ChannelPreset): MusicLibraryCategory {
  const base = preset.basedOn ?? preset.id;
  return (
    (isBuiltInPresetId(base)
      ? (MUSIC_LIBRARY_BY_PRESET[base] as MusicLibraryCategory)
      : undefined) ?? "history"
  );
}

const Library = ({
  preset,
  busy,
  onSelect,
}: {
  preset: ChannelPreset;
  busy: boolean;
  onSelect: (select: () => Promise<MusicTrack>) => void;
}) => {
  const [category, setCategory] = useState(() => defaultCategory(preset));
  const [library, setLibrary] = useState<Record<
    MusicLibraryCategory,
    LibraryTrack[]
  > | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let cancelled = false;
    fetchMusicLibrary().then(
      (loaded) => {
        if (cancelled) return;
        setLibrary(loaded);
        setError(null);
      },
      (cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const tracks = library?.[category] ?? [];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1">
          <FieldLabel htmlFor="library-category">Κατηγορία</FieldLabel>
          <select
            id="library-category"
            className="field min-h-11"
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as MusicLibraryCategory)
            }
          >
            {MUSIC_LIBRARY_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {MUSIC_LIBRARY_LABELS[value]} ({library?.[value].length ?? "…"})
              </option>
            ))}
          </select>
        </div>
        <IconButton
          label="Ανανέωση βιβλιοθήκης"
          className="size-11"
          onClick={reload}
        >
          <RefreshCw className="size-4" aria-hidden />
        </IconButton>
      </div>
      {error ? (
        <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
          {error}
        </Note>
      ) : library === null ? (
        <p className="text-sm text-muted">Φόρτωση…</p>
      ) : tracks.length === 0 ? (
        <p className="text-sm text-muted">
          Ο φάκελος είναι άδειος. Βάλε αρχεία MP3, WAV ή M4A στο{" "}
          <code className="text-ink">public/music/presets/{category}/</code> και
          πάτα ανανέωση.
        </p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {tracks.map((track) => (
            <li
              key={track.file}
              className="flex flex-wrap items-center gap-3 p-2 pl-3"
            >
              <span className="min-w-0 flex-1 text-sm font-bold break-words">
                {track.name}
              </span>
              <audio
                controls
                preload="none"
                src={libraryPreviewUrl(track)}
                aria-label={`Προακρόαση: ${track.name}`}
                className="h-9 w-56 max-w-full"
              />
              <Button
                disabled={busy}
                onClick={() =>
                  onSelect(() =>
                    selectPoolTrack({
                      source: "local",
                      category: track.category,
                      file: track.file,
                    }),
                  )
                }
              >
                Επιλογή
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

const Online = ({
  preset,
  busy,
  onSelect,
}: {
  preset: ChannelPreset;
  busy: boolean;
  onSelect: (select: () => Promise<MusicTrack>) => void;
}) => {
  const [query, setQuery] = useState(preset.musicMoodTag ?? "");
  const [tracks, setTracks] = useState<OnlineTrack[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const search = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!query.trim()) return;
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setSearching(true);
    setError(null);
    try {
      setTracks(await searchOnlineMusic(query, current.signal));
    } catch (cause) {
      if (!current.signal.aborted) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      if (!current.signal.aborted) setSearching(false);
    }
  };

  return (
    <div className="space-y-3">
      <Note tone="muted">
        Μουσική από το <strong className="text-ink">Free To Use</strong>, με τη
        δωρεάν άδειά τους: μόνο για δικό σου περιεχόμενο (όχι διαφημιστικό ή
        χορηγούμενο), με υποχρεωτικό attribution στην περιγραφή πριν το βίντεο
        γίνει δημόσιο. Το Studio το κρατά μαζί με τη μουσική.
      </Note>
      <form onSubmit={(event) => void search(event)} className="flex gap-2">
        <label htmlFor="online-query" className="sr-only">
          Αναζήτηση μουσικής
        </label>
        <input
          id="online-query"
          className="field min-h-11"
          placeholder="π.χ. epic cinematic, acoustic warm"
          maxLength={100}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button
          type="submit"
          variant="primary"
          disabled={searching || !query.trim()}
        >
          {searching ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          ) : (
            <Search className="size-4" aria-hidden />
          )}
          Αναζήτηση
        </Button>
      </form>
      {error ? (
        <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
          {error}
        </Note>
      ) : null}
      {tracks && tracks.length === 0 ? (
        <p className="text-sm text-muted">
          Κανένα δωρεάν κομμάτι για «{query}».
        </p>
      ) : null}
      {tracks && tracks.length > 0 ? (
        <ul className="max-h-96 divide-y divide-line overflow-y-auto rounded-lg border border-line">
          {tracks.map((track) => (
            <li
              key={track.id}
              className="flex flex-wrap items-center gap-3 p-2"
            >
              {track.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- εξωτερική μικρογραφία, χωρίς optimizer
                <img
                  src={track.coverUrl}
                  alt=""
                  width={40}
                  height={40}
                  loading="lazy"
                  className="size-10 shrink-0 rounded object-cover"
                />
              ) : null}
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-bold break-words">{track.title}</p>
                <p className="text-muted">
                  {track.artist} · {formatClock(track.durationInSeconds)}
                  {track.genre ? ` · ${track.genre}` : ""}
                </p>
              </div>
              <audio
                controls
                preload="none"
                src={track.previewUrl}
                aria-label={`Προακρόαση: ${track.title}`}
                className="h-9 w-56 max-w-full"
              />
              <Button
                disabled={busy}
                onClick={() =>
                  onSelect(() =>
                    selectPoolTrack({ source: "freetouse", trackId: track.id }),
                  )
                }
              >
                Use Track
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};

/** Music Pool: τοπική βιβλιοθήκη ανά κατηγορία και αναζήτηση royalty-free μουσικής online. */
export const MusicPool = ({
  preset,
  busy,
  onSelect,
}: {
  preset: ChannelPreset;
  busy: boolean;
  onSelect: (select: () => Promise<MusicTrack>) => void;
}) => {
  const [source, setSource] = useState<Source>("library");
  return (
    <div className="space-y-3">
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Πηγή μουσικής"
      >
        {(
          [
            ["library", "Τοπική βιβλιοθήκη", HardDrive],
            ["online", "Online (Free To Use)", Globe],
          ] as const
        ).map(([value, label, Icon]) => (
          <Button
            key={value}
            aria-pressed={source === value}
            className={source === value ? "border-accent" : ""}
            onClick={() => setSource(value)}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Button>
        ))}
      </div>
      {source === "library" ? (
        <Library preset={preset} busy={busy} onSelect={onSelect} />
      ) : (
        <Online preset={preset} busy={busy} onSelect={onSelect} />
      )}
    </div>
  );
};
