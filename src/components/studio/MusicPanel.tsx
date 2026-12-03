import {
  LoaderCircle,
  Music,
  Trash2,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { useEffect, useState, type Dispatch } from "react";
import {
  deleteMusic,
  fetchMusicPresets,
  selectMusicPreset,
  uploadMusic,
} from "@/lib/api-client";
import type { EpisodeAction } from "@/lib/episode-reducer";
import {
  DEFAULT_DUCKING_VOLUME,
  DEFAULT_MUSIC_VOLUME,
  type MusicPresetInfo,
  type MusicTrack,
} from "@/lib/music";
import { formatClock } from "@/lib/timing";
import type { BackgroundMusic, ChannelPreset } from "@/types/episode";
import { MusicPool } from "./MusicPool";
import { HelpPopover } from "./HelpPopover";
import { Button, CopyButton, Note } from "./ui";

type MusicTab = "mine" | "pool";

const percent = (value: number) => `${Math.round(value * 100)}%`;

const VolumeSlider = ({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: number;
  onChange: (value: number) => void;
}) => (
  <div>
    <div className="mb-1 flex items-baseline justify-between gap-3">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <span className="text-sm text-muted tabular-nums">{percent(value)}</span>
    </div>
    <input
      id={id}
      type="range"
      min={0}
      max={1}
      step={0.01}
      value={value}
      aria-valuetext={percent(value)}
      onChange={(event) => onChange(Number(event.target.value))}
      className="h-6 w-full accent-accent"
    />
    <p className="text-xs text-muted">{hint}</p>
  </div>
);

export const MusicPanel = ({
  music,
  preset,
  dispatch,
}: {
  music: BackgroundMusic | undefined;
  preset: ChannelPreset;
  dispatch: Dispatch<EpisodeAction>;
}) => {
  const [presets, setPresets] = useState<MusicPresetInfo[]>([]);
  const [tab, setTab] = useState<MusicTab>("mine");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchMusicPresets().then(setPresets, () => setPresets([]));
  }, []);

  const applyTrack = (track: MusicTrack) => {
    dispatch({
      type: "set-music",
      music: {
        ...track,
        volume: music?.volume ?? DEFAULT_MUSIC_VOLUME,
        duckingVolume: music?.duckingVolume ?? DEFAULT_DUCKING_VOLUME,
        loop: music?.loop ?? true,
      },
    });
    // Το προηγούμενο αρχείο δεν το χρειάζεται πια κανείς. Αν το σβήσιμο αποτύχει, δεν πειράζει.
    if (music && music.url !== track.url)
      void deleteMusic(music.url).catch(() => undefined);
  };

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    run(async () => {
      if (!music) return;
      dispatch({ type: "set-music", music: undefined });
      await deleteMusic(music.url).catch(() => undefined);
    });

  const uploadInput = (
    <label
      className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line-strong bg-raised px-4 text-sm font-bold transition duration-150 hover:border-accent ${busy ? "pointer-events-none opacity-60" : ""}`}
    >
      <input
        type="file"
        accept="audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,.mp3,.wav,.m4a"
        className="sr-only"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void run(async () => applyTrack(await uploadMusic(file)));
        }}
      />
      {busy ? (
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
      ) : (
        <Upload className="size-4" aria-hidden />
      )}
      {music ? "Άλλο κομμάτι" : "Ανέβασμα MP3 / WAV / M4A"}
    </label>
  );

  return (
    <section
      aria-labelledby="music-heading"
      className="space-y-4 rounded-xl border border-line bg-panel p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2
            id="music-heading"
            className="flex items-center gap-2 text-sm font-bold"
          >
            <Music className="size-4 text-accent" aria-hidden />
            Μουσική Υπόκρουση
          </h2>
          <HelpPopover topic="music-sfx" />
        </div>
        {music ? (
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => void remove()}
              disabled={busy}
              className="hover:text-danger"
            >
              <Trash2 className="size-4" aria-hidden />
              Αφαίρεση
            </Button>
          </div>
        ) : null}
      </div>

      {music ? (
        <>
          <p className="text-sm">
            <span className="font-bold break-words">{music.name}</span>
            {music.durationInSeconds ? (
              <span className="text-muted tabular-nums">
                {" "}
                · {formatClock(music.durationInSeconds)}
              </span>
            ) : null}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <VolumeSlider
              id="music-volume"
              label="Βασική ένταση"
              hint="Όταν δεν μιλά ο αφηγητής"
              value={music.volume}
              onChange={(volume) =>
                dispatch({ type: "update-music", patch: { volume } })
              }
            />
            <VolumeSlider
              id="music-ducking"
              label="Ένταση κατά την ομιλία"
              hint="Χαμηλώνει αυτόματα κάτω από τη φωνή"
              value={music.duckingVolume}
              onChange={(duckingVolume) =>
                dispatch({ type: "update-music", patch: { duckingVolume } })
              }
            />
          </div>
          <label className="flex min-h-9 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-accent"
              checked={music.loop}
              onChange={(event) =>
                dispatch({
                  type: "update-music",
                  patch: { loop: event.target.checked },
                })
              }
            />
            Επανάληψη αν το κομμάτι είναι μικρότερο από το βίντεο
          </label>
          {music.attribution ? (
            <div className="space-y-2 rounded-lg border border-warn/50 bg-ground p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-warn">
                  Υποχρεωτικό attribution στην περιγραφή του βίντεο
                </p>
                <CopyButton
                  compact
                  label="Αντιγραφή attribution"
                  text={music.attribution}
                />
              </div>
              <pre className="font-sans text-sm whitespace-pre-wrap text-ink">
                {music.attribution}
              </pre>
              <p className="text-xs text-muted">
                Βάλ&apos; το πριν το βίντεο γίνει δημόσιο ή unlisted, αλλιώς
                μπορεί να έρθει Content ID claim. Μπαίνει αυτόματα και στην
                περιγραφή του SEO pack.
              </p>
            </div>
          ) : null}
        </>
      ) : null}

      <div>
        <div
          role="tablist"
          aria-label="Από πού έρχεται η μουσική"
          className="mb-3 inline-flex rounded-lg border border-line bg-ground p-1"
        >
          {(
            [
              ["mine", "Τα κομμάτια μου"],
              ["pool", "Music Pool"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              id={`music-tab-${value}`}
              aria-selected={tab === value}
              aria-controls={`music-panel-${value}`}
              onClick={() => setTab(value)}
              className={`min-h-9 rounded-md px-3 text-sm font-bold transition-colors duration-150 ${
                tab === value
                  ? "bg-accent text-ground"
                  : "text-muted hover:bg-raised hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "mine" ? (
          <div
            role="tabpanel"
            id="music-panel-mine"
            aria-labelledby="music-tab-mine"
            className="flex flex-wrap items-center gap-2"
          >
            {uploadInput}
            {presets.map((track) => (
              <Button
                key={track.id}
                disabled={busy}
                title={track.description}
                onClick={() =>
                  void run(async () =>
                    applyTrack(await selectMusicPreset(track.id)),
                  )
                }
              >
                {track.name}
              </Button>
            ))}
          </div>
        ) : (
          <div
            role="tabpanel"
            id="music-panel-pool"
            aria-labelledby="music-tab-pool"
          >
            <MusicPool
              preset={preset}
              busy={busy}
              onSelect={(select) => run(async () => applyTrack(await select()))}
            />
          </div>
        )}
      </div>

      {error ? (
        <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
          {error}
        </Note>
      ) : null}
    </section>
  );
};
