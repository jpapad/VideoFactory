"use client";

import type { PlayerRef } from "@remotion/player";
import {
  AudioLines,
  BookA,
  BookImage,
  CircleCheck,
  CircleHelp,
  Download,
  Clapperboard,
  ImageIcon,
  Library,
  LoaderCircle,
  Plus,
  RotateCcw,
  TriangleAlert,
  WandSparkles,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBatchAudio, type BatchAudioState } from "@/hooks/useBatchAudio";
import { useEpisode, type SaveState } from "@/hooks/useEpisode";
import {
  createLibraryEpisode,
  deleteLibraryEpisode,
  duplicateLibraryEpisode,
  fetchEpisode,
  fetchEpisodes,
  importLibraryEpisode,
  importProjectFolder,
  setLibraryEpisodeSeries,
} from "@/lib/api-client";
import { writeActiveSeries } from "@/lib/series";
import {
  ACTIVE_EPISODE_KEY,
  migrateLegacyEpisode,
} from "@/lib/episode-migration";
import { PresetsProvider, usePresets } from "@/hooks/usePresets";
import {
  PronunciationProvider,
  usePronunciations,
} from "@/hooks/usePronunciations";
import { countPreflightWarnings, runPreflight } from "@/lib/preflight";
import { collectImagePrompts, createScene, getSceneTitle } from "@/lib/scene";
import { buildTimeline } from "@/lib/timing";
import { DEFAULT_PRESET_ID, findPreset } from "@/presets";
import type { HelpTopicId } from "@/lib/help-content";
import type { ChannelPreset, Episode, Scene } from "@/types/episode";
import {
  EpisodeLibraryDialog,
  StatusBadge,
  type LibraryAction,
} from "./EpisodeLibraryDialog";
import { ExportPanel } from "./ExportPanel";
import { IdeaDialog } from "./IdeaDialog";
import { MusicPanel } from "./MusicPanel";
import {
  PresetEditorDialog,
  type PresetEditorMode,
} from "./PresetEditorDialog";
import { Inspector, type InspectorTab } from "./Inspector";
import { PresetSelector } from "./PresetSelector";
import { getSceneStatus, SceneList } from "./SceneList";
import { PreviewPanel } from "./PreviewPanel";
import { HelpGuideContext, HelpPopover } from "./HelpPopover";
import { PronunciationDialog } from "./PronunciationDialog";
import { UserGuideDrawer } from "./UserGuideDrawer";
import { VisualDictionaryDialog } from "./VisualDictionaryDialog";
import { NarrationVoicePanel } from "./NarrationVoicePanel";
import { ProjectFolderPanel } from "./ProjectFolderPanel";
import { SceneTimeline } from "./SceneTimeline";
import { SeriesField } from "./SeriesField";
import { useVoices } from "./VoiceSelect";
import { SceneCard } from "./SceneCard";
import { ScriptImportDialog } from "./ScriptImportDialog";
import { SeoPanel } from "./SeoPanel";
import { StylePanel } from "./StylePanel";
import { EpisodeEffectsPanel } from "./EffectsFields";
import { BrandClipsPanel } from "./BrandClipsPanel";
import { useBrandClips } from "@/hooks/useBrandClips";
import { buildBrandClipsProps, resolveBrandClipSettings } from "@/lib/brand-clips";
import { ThumbnailStudioModal } from "./ThumbnailStudioModal";
import { Button, CopyButton, Note } from "./ui";

type Dialog =
  | "pronunciation"
  | "visual-dictionary"
  | "script"
  | "idea"
  | "library"
  | "thumbnail"
  | null;

const SaveIndicator = ({
  save,
  onRetry,
}: {
  save: SaveState;
  onRetry: () => void;
}) => {
  if (save.status === "error") {
    return (
      <span
        role="alert"
        className="flex items-center gap-2 text-xs text-danger"
      >
        <TriangleAlert className="size-4" aria-hidden />
        Δεν αποθηκεύτηκε: {save.message}
        <button type="button" className="font-bold underline" onClick={onRetry}>
          Ξανά
        </button>
      </span>
    );
  }
  const time =
    save.status === "saved" && save.at
      ? ` ${new Date(save.at).toLocaleTimeString("el-GR", { hour: "2-digit", minute: "2-digit" })}`
      : "";
  return (
    <span role="status" className="text-xs text-muted">
      {save.status === "saved" ? `Αποθηκεύτηκε${time}` : "Αποθήκευση…"}
    </span>
  );
};

const BatchStatus = ({
  state,
  onCancel,
  onDismiss,
}: {
  state: BatchAudioState;
  onCancel: () => void;
  onDismiss: () => void;
}) => {
  if (state.status === "idle") return null;
  if (state.status === "running") {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel p-3">
        <LoaderCircle className="size-4 animate-spin text-accent" aria-hidden />
        <span role="status" className="min-w-0 flex-1 text-sm">
          {state.force
            ? `Αναγέννηση ήχου ${state.done + 1}/${state.total}… «${state.current}»`
            : `Ήχος: ${state.done}/${state.total} σκηνές… «${state.current}»`}
        </span>
        <Button onClick={onCancel}>Ακύρωση</Button>
      </div>
    );
  }
  const messages = {
    done: (
      <Note tone="ok" icon={<CircleCheck aria-hidden />}>
        {state.status === "done" && state.force
          ? `Ξαναφτιάχτηκε ο ήχος σε ${state.total} σκηνές. Εικόνες και κάρτες έμειναν ίδιες.`
          : `Έτοιμος ο ήχος για ${state.status === "done" ? state.total : 0} σκηνές.`}
      </Note>
    ),
    cancelled: (
      <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
        Ακυρώθηκε. Ολοκληρώθηκαν{" "}
        {"done" in state ? `${state.done}/${state.total}` : ""} σκηνές.
      </Note>
    ),
    error: (
      <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
        Σταμάτησε στη σκηνή {state.status === "error" ? state.message : ""}
      </Note>
    ),
  };
  return (
    <div className="flex items-start justify-between gap-3 rounded-lg border border-line bg-panel p-3">
      {messages[state.status]}
      <Button onClick={onDismiss}>OK</Button>
    </div>
  );
};

const StudioView = ({
  initial,
  notice,
  onSwitch,
}: {
  initial: Episode;
  notice?: string;
  /** Άνοιγμα άλλου επεισοδίου (το τρέχον έχει ήδη αποθηκευτεί), με προαιρετικό μήνυμα. */
  onSwitch: (episode: Episode, notice?: string) => void;
}) => {
  const { episode, dispatch, meta, refreshMeta, save, flush } =
    useEpisode(initial);
  const [bootNotice, setBootNotice] = useState(notice);
  const { presets, loaded: presetsLoaded } = usePresets();
  const { rules } = usePronunciations();
  const { voices } = useVoices();
  const preset = findPreset(presets, episode.presetId);
  const presetMissing = presetsLoaded && preset.id !== episode.presetId;
  const playerRef = useRef<PlayerRef>(null);
  const [openDialog, setOpenDialog] = useState<Dialog>(null);
  const [selectedId, setSelectedId] = useState<string | null>(
    initial.scenes[0]?.id ?? null,
  );
  const [tab, setTab] = useState<InspectorTab>("scene");
  // «Οδηγός Χρήσης»: ανοίγει από το header ή από το «?» οποιασδήποτε λειτουργίας.
  const [guide, setGuide] = useState<{ open: boolean; topic?: HelpTopicId }>({
    open: false,
  });
  const openGuide = useCallback(
    (topic?: HelpTopicId) => setGuide({ open: true, topic }),
    [],
  );
  const closeDialog = useCallback(() => setOpenDialog(null), []);
  const [presetEditor, setPresetEditor] = useState<{
    mode: PresetEditorMode;
    key: number;
  } | null>(null);
  const [showSrefTip, setShowSrefTip] = useState(false);
  const batch = useBatchAudio({
    episode,
    rules,
    preset,
    dispatch,
  });

  const timeline = useMemo(
    () => buildTimeline(episode.scenes, preset.fps),
    [episode.scenes, preset.fps],
  );

  // Intro/Outro βίντεο: μόνο όσα είναι ενεργά και υπάρχουν στο public/assets/brand/.
  const brandClipFiles = useBrandClips(preset.aspectRatio);
  const introSetting = episode.brandClips?.intro ?? preset.brandClips?.intro;
  const outroSetting = episode.brandClips?.outro ?? preset.brandClips?.outro;
  const brandClips = useMemo(
    () =>
      buildBrandClipsProps(
        resolveBrandClipSettings(
          { brandClips: { intro: introSetting, outro: outroSetting } },
          {},
        ),
        brandClipFiles.statuses,
        preset.fps,
      ),
    [introSetting, outroSetting, brandClipFiles.statuses, preset.fps],
  );
  // Οι σκηνές ξεκινούν μετά το intro: εκεί πηγαίνει το seek σε σκηνή.
  const introFramesRef = useRef(0);
  useEffect(() => {
    introFramesRef.current = brandClips?.intro?.durationInFrames ?? 0;
  }, [brandClips]);

  // Το ref κρατά το onPreview σταθερό, ώστε το memo των SceneCard να έχει νόημα.
  const timelineRef = useRef(timeline);
  useEffect(() => {
    timelineRef.current = timeline;
  }, [timeline]);

  const seekToScene = useCallback((sceneId: string) => {
    const entry = timelineRef.current.find((e) => e.scene.id === sceneId);
    if (entry) playerRef.current?.seekTo(introFramesRef.current + entry.from);
  }, []);

  const playFromScene = useCallback(
    (sceneId: string) => {
      seekToScene(sceneId);
      playerRef.current?.play();
    },
    [seekToScene],
  );

  const jumpToScene = useCallback(
    (sceneId: string) => {
      setSelectedId(sceneId);
      setTab("scene");
      seekToScene(sceneId);
      // Μετά το render της καρτέλας «Σκηνή»: το focus στην κάρτα της σκηνής.
      requestAnimationFrame(() => {
        const card = document.getElementById(`scene-${sceneId}`);
        card?.scrollIntoView({ block: "start" });
        card?.focus({ preventScroll: true });
      });
    },
    [seekToScene],
  );

  /** Το demo ανοίγει ως νέο επεισόδιο της βιβλιοθήκης: το τρέχον μένει όπως είναι. */
  const openDemo = async () => {
    await flush();
    onSwitch(await createLibraryEpisode({ template: "demo" }));
  };

  const onExported = useCallback(
    (url: string) => {
      refreshMeta({ exportedVideoUrl: url });
      // Το «Exported» το αποφασίζει ο server, αφού δει το ίδιο περιεχόμενο με το render.
      void flush()
        .then(() => fetchEpisode(episode.id))
        .then(
          (saved) =>
            refreshMeta({
              status: saved.status,
              exportedVideoUrl: saved.exportedVideoUrl,
              updatedAt: saved.updatedAt,
            }),
          () => undefined,
        );
    },
    [episode.id, flush, refreshMeta],
  );

  const onLibraryAction = async (
    action: LibraryAction,
  ): Promise<string | void> => {
    if (action.type === "open") {
      await flush();
      onSwitch(await fetchEpisode(action.id));
      return;
    }
    if (action.type === "create") {
      await flush();
      onSwitch(
        await createLibraryEpisode({
          presetId: action.presetId,
          ...(action.seriesId ? { seriesId: action.seriesId } : {}),
        }),
      );
      return;
    }
    if (action.type === "series-deleted") {
      if (episode.seriesId === action.seriesId) dispatch({ type: "set-series", seriesId: undefined });
      return;
    }
    if (action.type === "set-series") {
      // Το ανοιχτό επεισόδιο αλλάζει μέσα από το Studio, ώστε το auto-save να μην το γυρίσει πίσω.
      if (action.id === episode.id) dispatch({ type: "set-series", seriesId: action.seriesId });
      else await setLibraryEpisodeSeries(action.id, action.seriesId ?? null);
      return;
    }
    if (action.type === "import-folder") {
      await flush();
      const { episode: imported, notes } = await importProjectFolder(action.files);
      onSwitch(
        imported,
        [`Ο φάκελος έργου άνοιξε ως νέο επεισόδιο «${imported.title || "Χωρίς τίτλο"}».`, ...notes].join(" "),
      );
      return;
    }
    if (action.type === "duplicate") {
      await flush();
      const copy = await duplicateLibraryEpisode(action.id);
      return `Δημιουργήθηκε «${copy.title}», με δικά του αντίγραφα των αρχείων.`;
    }
    const result = await deleteLibraryEpisode(action.episode.id);
    if (action.episode.id === episode.id) {
      // Το ανοιχτό επεισόδιο διαγράφηκε: ανοίγει το πιο πρόσφατο ή ένα νέο κενό.
      const { episodes } = await fetchEpisodes();
      onSwitch(
        episodes[0]
          ? await fetchEpisode(episodes[0].id)
          : await createLibraryEpisode({ presetId: episode.presetId }),
      );
    }
    const removed = result.removedFiles.length;
    const kept = result.keptFiles.length;
    return [
      `Διαγράφηκε το «${action.episode.title || "Χωρίς τίτλο"}» και ${removed === 1 ? "1 αρχείο του" : `${removed} αρχεία του`}.`,
      kept > 0 ? `${kept} κοινά αρχεία έμειναν.` : "",
    ]
      .filter(Boolean)
      .join(" ");
  };

  const editPreset = (mode: PresetEditorMode) =>
    setPresetEditor((current) => ({ mode, key: (current?.key ?? 0) + 1 }));

  const onPresetDeleted = (deleted: ChannelPreset) => {
    if (deleted.id === episode.presetId) {
      dispatch({
        type: "set-preset",
        presetId: deleted.basedOn ?? DEFAULT_PRESET_ID,
      });
    }
  };

  const imagePrompts = collectImagePrompts(episode.scenes);
  const running = batch.state.status === "running";
  const selectedScene =
    episode.scenes.find((scene) => scene.id === selectedId) ??
    episode.scenes[0] ??
    null;
  const warnings = countPreflightWarnings(
    runPreflight({ episode, preset, rules }),
  );
  const audioCounts = episode.scenes.reduce(
    (counts, scene) => {
      const status = getSceneStatus(scene, rules).audio;
      if (status) counts[status] += 1;
      return counts;
    },
    { ready: 0, stale: 0, missing: 0 },
  );
  const speaking = audioCounts.ready + audioCounts.stale + audioCounts.missing;

  /** Επιλογή σκηνής από τη λίστα ή το timeline: ο Player πάει εκεί, ο Inspector τη δείχνει. */
  const selectScene = useCallback(
    (sceneId: string) => {
      setSelectedId(sceneId);
      seekToScene(sceneId);
    },
    [seekToScene],
  );

  const addScene = useCallback(() => {
    const scene = createScene(episode.scenes.length, preset);
    dispatch({ type: "add-scene", scene });
    setSelectedId(scene.id);
    setTab("scene");
  }, [dispatch, episode.scenes.length, preset]);

  /** Timeline: νέα σκηνή αμέσως μετά από μια σκηνή (ή στην αρχή). */
  const insertSceneAfter = useCallback(
    (sceneId: string | null) => {
      const index = sceneId
        ? episode.scenes.findIndex((scene) => scene.id === sceneId) + 1
        : 0;
      const scene = createScene(index, preset);
      dispatch({ type: "insert-scene", scene, index });
      setSelectedId(scene.id);
      setTab("scene");
    },
    [dispatch, episode.scenes, preset],
  );

  /** Timeline: αφαίρεση σκηνής (με επιβεβαίωση αν έχει περιεχόμενο). Τα αρχεία της μένουν στον δίσκο. */
  const removeScene = useCallback(
    (scene: Scene) => {
      const hasContent = Boolean(
        scene.narrationText.trim() || scene.ttsText.trim() || scene.imageUrl || scene.audioUrl,
      );
      if (hasContent && !window.confirm(`Να αφαιρεθεί η σκηνή «${getSceneTitle(scene)}»;`)) {
        return;
      }
      const index = episode.scenes.findIndex((item) => item.id === scene.id);
      const neighbour = episode.scenes[index + 1] ?? episode.scenes[index - 1] ?? null;
      dispatch({ type: "remove-scene", id: scene.id });
      setSelectedId(neighbour?.id ?? null);
    },
    [dispatch, episode.scenes],
  );

  const openExport = useCallback(() => {
    setTab("export");
    // Μετά το render της καρτέλας: το focus στο κουμπί της εξαγωγής.
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>("[data-export-button]")?.focus(),
    );
  }, []);

  // Συντομεύσεις πληκτρολογίου. Δεν ενεργούν όταν γράφεις σε πεδίο ή όταν είναι ανοιχτό παράθυρο.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target?.closest("input, textarea, select, [contenteditable='true'], dialog[open], [popover]")
      ) {
        return;
      }
      if (document.querySelector("dialog[open]")) return;
      // Space πάνω σε κουμπί, σύνδεσμο ή tab: το πατά, δεν ξεκινά αναπαραγωγή.
      if (
        event.key === " " &&
        target?.closest("button, a, summary, label, [role='tab'], [role='radio']")
      ) {
        return;
      }
      const mod = event.metaKey || event.ctrlKey;
      const scenes = episode.scenes;
      const index = scenes.findIndex((scene) => scene.id === selectedScene?.id);
      const player = playerRef.current;

      let handled = true;
      if (mod && event.key.toLowerCase() === "i") setOpenDialog("idea");
      else if (mod && event.key.toLowerCase() === "e") openExport();
      else if (mod) handled = false;
      else if (event.key === " " && player) player.toggle();
      else if (event.key === "ArrowDown" && scenes.length > 0)
        selectScene(scenes[Math.min(scenes.length - 1, index + 1)].id);
      else if (event.key === "ArrowUp" && scenes.length > 0)
        selectScene(scenes[Math.max(0, index - 1)].id);
      else if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && player) {
        player.pause();
        player.seekTo(
          Math.max(0, player.getCurrentFrame() + (event.key === "ArrowLeft" ? -1 : 1)),
        );
      } else if (event.key === "n" || event.key === "N") {
        if (event.shiftKey) handled = false;
        else addScene();
      } else if (event.key === "G" && event.shiftKey) {
        if (!running && rules !== null && batch.pending > 0) void batch.start();
      } else if (event.key === "?") openGuide();
      else handled = false;
      if (handled) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    addScene,
    batch,
    episode.scenes,
    openExport,
    openGuide,
    rules,
    running,
    selectScene,
    selectedScene?.id,
  ]);

  const toolHelp = "inline-flex items-center";

  return (
    <HelpGuideContext.Provider value={openGuide}>
    <div className="relative flex min-h-dvh flex-col lg:h-dvh lg:overflow-hidden">
      {/* Top Studio Bar */}
      <header className="border-b border-line bg-panel">
        <div className="flex flex-wrap items-center gap-3 px-4 py-2.5">
          <h1 className="flex items-center gap-2.5 border-line pr-3 text-[15px] font-bold tracking-tight sm:border-r">
            <Clapperboard className="size-[22px] text-accent" aria-hidden />
            VideoFactory Studio
          </h1>
          <PresetSelector
            preset={preset}
            value={episode.presetId}
            onChange={(presetId) => dispatch({ type: "set-preset", presetId })}
            onDuplicate={(source) => editPreset({ kind: "duplicate", source })}
            onEdit={(edited) => editPreset({ kind: "edit", preset: edited })}
            onDeleted={onPresetDeleted}
          />
          <SeriesField
            id="episode-series"
            compact
            label="Σειρά του επεισοδίου"
            channelId={episode.presetId}
            value={episode.seriesId}
            onChange={(seriesId) => {
              dispatch({ type: "set-series", seriesId });
              writeActiveSeries(browserStorage(), episode.presetId, seriesId);
            }}
          />
          <div className="flex min-w-[min(16rem,100%)] flex-[1_1_16rem] items-center gap-2.5">
            <label htmlFor="episode-title" className="sr-only">
              Τίτλος επεισοδίου
            </label>
            <input
              id="episode-title"
              className="min-h-10 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2.5 text-base font-semibold transition-colors duration-150 placeholder:text-subtle hover:border-line-strong focus:border-accent focus:outline-none"
              maxLength={300}
              placeholder="Τίτλος επεισοδίου, π.χ. Ο μύθος του Ικάρου"
              value={episode.title}
              onChange={(event) =>
                dispatch({ type: "set-title", title: event.target.value })
              }
            />
            {meta.status ? <StatusBadge status={meta.status} /> : null}
            <SaveIndicator save={save} onRetry={() => void flush()} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              className="max-2xl:px-3"
              onClick={() => void openDemo()}
              title="Ανοίγει το demo ως νέο επεισόδιο της βιβλιοθήκης"
              aria-label="Φόρτωση demo"
            >
              <RotateCcw className="size-4" aria-hidden />
              <span className="max-2xl:sr-only">Φόρτωση demo</span>
            </Button>
            <Button onClick={() => openGuide()} aria-haspopup="dialog" title="Οδηγός Χρήσης (?)">
              <CircleHelp className="size-4" aria-hidden />
              Οδηγός
            </Button>
            <Button variant="primary" onClick={openExport} title="Export MP4 (⌘E)">
              <Download className="size-4" aria-hidden />
              Export MP4
            </Button>
          </div>
        </div>
        <nav
          aria-label="Εργαλεία επεισοδίου"
          className="flex flex-wrap items-center gap-0.5 border-t border-white/6 px-3 pt-1.5 pb-2"
        >
          <span className={toolHelp}>
            <Button variant="ghost" className="min-h-10 px-2.5 text-[13px]" onClick={() => setOpenDialog("library")}>
              <Library className="size-4" aria-hidden />
              Βιβλιοθήκη
            </Button>
            <HelpPopover topic="episode-library" />
          </span>
          <span className={toolHelp}>
            <Button
              className="min-h-10 border-accent/50 bg-accent/12 px-2.5 text-[13px] text-accent-text hover:border-accent hover:bg-accent/18"
              onClick={() => setOpenDialog("idea")}
              title="Δημιουργία από Ιδέα (⌘I)"
            >
              <WandSparkles className="size-4" aria-hidden />
              Ιδέα / Συνταγή URL
            </Button>
            <HelpPopover topic="idea-recipe-url" />
          </span>
          <span className={toolHelp}>
            <Button
              variant="ghost"
              className="min-h-10 px-2.5 text-[13px]"
              disabled={running || rules === null || batch.pending === 0}
              title={
                batch.pending === 0
                  ? "Όλες οι σκηνές έχουν ενημερωμένο ήχο"
                  : `${batch.pending} σκηνές χωρίς ήχο ή με παλιό ήχο (⇧G)`
              }
              onClick={() => void batch.start()}
            >
              <AudioLines className="size-4" aria-hidden />
              Generate All Audio
              {batch.pending > 0 ? (
                <span className="rounded-full bg-accent px-1.5 text-xs font-bold text-ground tabular-nums">
                  {batch.pending}
                </span>
              ) : null}
            </Button>
            <HelpPopover topic="batch-audio" />
          </span>
          <span className={toolHelp}>
            <Button variant="ghost" className="min-h-10 px-2.5 text-[13px]" onClick={() => setOpenDialog("pronunciation")}>
              <BookA className="size-4" aria-hidden />
              Λεξικό Προφοράς
            </Button>
            <HelpPopover topic="pronunciation-dictionary" />
          </span>
          <span className={toolHelp}>
            <Button variant="ghost" className="min-h-10 px-2.5 text-[13px]" onClick={() => setOpenDialog("visual-dictionary")}>
              <BookImage className="size-4" aria-hidden />
              Εικαστικό Λεξικό
            </Button>
            <HelpPopover topic="visual-dictionary" />
          </span>
          <span className={toolHelp}>
            <Button variant="ghost" className="min-h-10 px-2.5 text-[13px]" onClick={() => setOpenDialog("thumbnail")}>
              <ImageIcon className="size-4" aria-hidden />
              Thumbnail Studio
            </Button>
            <HelpPopover topic="thumbnail-studio" />
          </span>
          <CopyButton
            compact
            label="Αντιγραφή όλων των Midjourney prompts"
            text={() => imagePrompts}
            disabled={imagePrompts === ""}
            onCopied={() => setShowSrefTip(true)}
          />
          <span className="ml-auto hidden text-xs text-subtle 2xl:inline">
            Space αναπαραγωγή · ↑↓ σκηνές · N νέα σκηνή · ? οδηγός
          </span>
        </nav>
        {bootNotice || showSrefTip || batch.state.status !== "idle" || presetMissing ? (
          <div className="space-y-2 px-4 pb-3">
            {bootNotice ? (
              <div className="flex items-start justify-between gap-3 rounded-lg border border-line bg-raised p-3">
                <Note tone="muted">{bootNotice}</Note>
                <Button onClick={() => setBootNotice(undefined)}>OK</Button>
              </div>
            ) : null}
            {presetMissing ? (
              <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
                Το κανάλι αυτού του επεισοδίου δεν υπάρχει πια. Διάλεξε άλλο από
                τον επιλογέα καναλιού.
              </Note>
            ) : null}
            <BatchStatus
              state={batch.state}
              onCancel={batch.cancel}
              onDismiss={batch.reset}
            />
            {showSrefTip ? (
              <div className="flex items-start justify-between gap-3 rounded-lg border border-line bg-raised p-3">
                <Note tone="muted">
                  Αντιγράφηκαν τα prompts όλων των σκηνών. Για ενιαίο ύφος,
                  πρόσθεσε σε κάθε prompt <code className="text-ink">--sref</code>{" "}
                  με μια εικόνα αναφοράς ή χρησιμοποίησε δικές σου φωτογραφίες
                  (στη γαστρονομία, το πραγματικό πιάτο πείθει περισσότερο).
                </Note>
                <Button onClick={() => setShowSrefTip(false)}>OK</Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </header>

      {/* Χώρος εργασίας: σκηνές | stage | inspector */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[19rem_minmax(0,1fr)_24rem] xl:grid-cols-[21rem_minmax(0,1fr)_26rem]">
        <div className="flex min-h-0 flex-col max-lg:max-h-[32rem]">
          <SceneList
            scenes={episode.scenes}
            timeline={timeline}
            preset={preset}
            rules={rules}
            selectedId={selectedScene?.id ?? null}
            onSelect={selectScene}
            onAdd={addScene}
            onImportScript={() => setOpenDialog("script")}
          />
        </div>

        <main className="flex min-h-0 min-w-0 flex-col max-lg:min-h-[36rem]">
          <PreviewPanel
            episode={episode}
            preset={preset}
            timeline={timeline}
            brandClips={brandClips}
            playerRef={playerRef}
            rules={rules}
            selectedSceneId={selectedScene?.id ?? null}
            onSeek={selectScene}
          />
          <SceneTimeline
            episode={episode}
            preset={preset}
            rules={rules}
            voices={voices}
            selectedId={selectedScene?.id ?? null}
            needsRerender={Boolean(meta.exportedVideoUrl) && meta.status !== "exported"}
            onEdit={jumpToScene}
            onInsertAfter={insertSceneAfter}
            onRemove={removeScene}
            onOpenExport={openExport}
            dispatch={dispatch}
          />
        </main>

        <Inspector
          tab={tab}
          onTab={setTab}
          warnings={warnings}
          panels={{
            scene: selectedScene ? (
              <ol className="list-none">
                <SceneCard
                  key={selectedScene.id}
                  scene={selectedScene}
                  preset={preset}
                  episodeVoiceId={episode.voiceId}
                  episodeEffects={episode.effects}
                  isLast={selectedScene.order === episode.scenes.length - 1}
                  dispatch={dispatch}
                  onPreview={playFromScene}
                />
              </ol>
            ) : (
              <div className="space-y-3 rounded-xl border border-dashed border-line-strong p-6 text-center text-sm text-muted">
                <p>Δεν υπάρχει σκηνή για επεξεργασία.</p>
                <Button variant="primary" onClick={addScene}>
                  <Plus className="size-4" aria-hidden />
                  Προσθήκη σκηνής
                </Button>
              </div>
            ),
            style: (
              <div className="space-y-4">
                <StylePanel episode={episode} preset={preset} dispatch={dispatch} />
                <EpisodeEffectsPanel episode={episode} dispatch={dispatch} />
                <BrandClipsPanel
                  episode={episode}
                  preset={preset}
                  statuses={brandClipFiles.statuses}
                  onRefresh={brandClipFiles.refresh}
                  dispatch={dispatch}
                />
              </div>
            ),
            audio: (
              <>
                <section
                  aria-labelledby="narration-heading"
                  className="space-y-3 rounded-xl border border-line bg-raised p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h2 id="narration-heading" className="text-sm font-bold">
                        Αφήγηση
                      </h2>
                      <HelpPopover topic="batch-audio" />
                    </div>
                    <span className="text-xs text-muted tabular-nums">
                      {audioCounts.ready} / {speaking} έτοιμες
                    </span>
                  </div>
                  {speaking > 0 ? (
                    <div className="flex h-2 gap-0.5 overflow-hidden rounded" aria-hidden>
                      <span className="bg-ok" style={{ flexGrow: audioCounts.ready }} />
                      <span className="bg-warn" style={{ flexGrow: audioCounts.stale }} />
                      <span className="bg-danger" style={{ flexGrow: audioCounts.missing }} />
                    </div>
                  ) : null}
                  <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
                    <span>
                      <span className="text-ok">●</span> {audioCounts.ready} έτοιμος
                    </span>
                    <span>
                      <span className="text-warn">●</span> {audioCounts.stale} παλιός (άλλαξε το κείμενο ή το λεξικό)
                    </span>
                    <span>
                      <span className="text-danger">●</span> {audioCounts.missing} λείπει
                    </span>
                  </p>
                  <Button
                    variant="primary"
                    className="w-full"
                    disabled={running || rules === null || batch.pending === 0}
                    onClick={() => void batch.start()}
                  >
                    <AudioLines className="size-4" aria-hidden />
                    {batch.pending > 0
                      ? `Generate All Audio · ${batch.pending} ${batch.pending === 1 ? "σκηνή" : "σκηνές"}`
                      : "Όλος ο ήχος είναι έτοιμος"}
                  </Button>
                  <NarrationVoicePanel
                    episode={episode}
                    preset={preset}
                    rules={rules}
                    running={running}
                    dispatch={dispatch}
                    onRegenerateAll={() => void batch.start({ force: true })}
                  />
                </section>
                <MusicPanel
                  music={episode.backgroundMusic}
                  preset={preset}
                  dispatch={dispatch}
                />
              </>
            ),
            export: (
              <>
                <ExportPanel
                  episode={episode}
                  preset={preset}
                  brandClipStatuses={brandClipFiles.statuses}
                  onJumpToScene={jumpToScene}
                  onExported={onExported}
                />
                <ProjectFolderPanel episodeId={episode.id} beforeExport={flush} />
                <SeoPanel episode={episode} />
              </>
            ),
          }}
        />
      </div>

      <EpisodeLibraryDialog
        open={openDialog === "library"}
        onClose={closeDialog}
        currentId={episode.id}
        currentPresetId={episode.presetId}
        beforeLoad={flush}
        onAction={onLibraryAction}
      />
      {openDialog === "thumbnail" ? (
        <ThumbnailStudioModal
          open
          onClose={closeDialog}
          episode={episode}
          preset={preset}
          thumbnailUrl={meta.thumbnailUrl}
          onSaved={(thumbnailUrl) => refreshMeta({ thumbnailUrl })}
        />
      ) : null}
      <PronunciationDialog
        open={openDialog === "pronunciation"}
        onClose={closeDialog}
      />
      <VisualDictionaryDialog
        open={openDialog === "visual-dictionary"}
        onClose={closeDialog}
      />
      <ScriptImportDialog
        open={openDialog === "script"}
        onClose={closeDialog}
        episode={episode}
        dispatch={dispatch}
      />
      <IdeaDialog
        open={openDialog === "idea"}
        onClose={closeDialog}
        episode={episode}
        dispatch={dispatch}
      />
      {presetEditor ? (
        <PresetEditorDialog
          key={presetEditor.key}
          mode={presetEditor.mode}
          onClose={() => setPresetEditor(null)}
          onSaved={(saved) =>
            dispatch({ type: "set-preset", presetId: saved.id })
          }
        />
      ) : null}
      <UserGuideDrawer
        open={guide.open}
        focusTopic={guide.topic}
        onClose={() => setGuide({ open: false })}
      />
    </div>
    </HelpGuideContext.Provider>
  );
};

type Boot =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "ready"; episode: Episode; notice?: string; key: number };

function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Το πρώτο άνοιγμα: μεταφορά του παλιού επεισοδίου από το localStorage, μετά το ενεργό επεισόδιο
 * της βιβλιοθήκης (ή το πιο πρόσφατο, ή ένα νέο από το demo αν η βιβλιοθήκη είναι άδεια).
 * Μία φορά ανά σελίδα, ακόμη κι αν το React τρέξει το effect δύο φορές (StrictMode).
 */
let startup: Promise<{ episode: Episode; notice?: string }> | null = null;

async function loadInitialEpisode(): Promise<{
  episode: Episode;
  notice?: string;
}> {
  const storage = browserStorage();
  let notice: string | undefined;
  if (storage) {
    try {
      const result = await migrateLegacyEpisode(storage, importLibraryEpisode);
      if (result.status === "migrated") {
        notice =
          "Το επεισόδιο που ήταν αποθηκευμένο στον browser μεταφέρθηκε στη Βιβλιοθήκη (data/episodes/). Ένα αντίγραφο μένει και στον browser.";
      } else if (result.status === "unreadable") {
        notice =
          "Το επεισόδιο που ήταν στον browser δεν διαβαζόταν· κρατήθηκε ως αντίγραφο ασφαλείας στο localStorage.";
      }
    } catch (error) {
      notice = `Η μεταφορά του επεισοδίου από τον browser δεν έγινε (${error instanceof Error ? error.message : String(error)}). Δεν χάθηκε τίποτα· θα ξαναδοκιμάσει στο επόμενο άνοιγμα.`;
    }
  }
  const { episodes } = await fetchEpisodes();
  let activeId: string | null = null;
  try {
    activeId = storage?.getItem(ACTIVE_EPISODE_KEY) ?? null;
  } catch {
    activeId = null;
  }
  const id = episodes.some((summary) => summary.id === activeId)
    ? activeId
    : (episodes[0]?.id ?? null);
  const episode = id
    ? await fetchEpisode(id)
    : await createLibraryEpisode({ template: "demo" });
  return { episode, notice };
}

const StudioBoot = () => {
  const [boot, setBoot] = useState<Boot>({ phase: "loading" });

  useEffect(() => {
    startup ??= loadInitialEpisode();
    startup.then(
      ({ episode, notice }) =>
        setBoot({ phase: "ready", episode, notice, key: 0 }),
      (error: unknown) => {
        startup = null;
        setBoot({
          phase: "error",
          message: error instanceof Error ? error.message : String(error),
        });
      },
    );
  }, []);

  const onSwitch = useCallback(
    (episode: Episode, notice?: string) =>
      setBoot((current) => ({
        phase: "ready",
        episode,
        notice,
        key: current.phase === "ready" ? current.key + 1 : 0,
      })),
    [],
  );

  if (boot.phase === "loading") {
    return (
      <div
        role="status"
        className="flex min-h-dvh items-center justify-center gap-3 text-muted"
      >
        <LoaderCircle className="size-5 animate-spin" aria-hidden />
        Φόρτωση της βιβλιοθήκης…
      </div>
    );
  }
  if (boot.phase === "error") {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-4 p-6 text-center">
        <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
          {boot.message}
        </Note>
        <Button onClick={() => window.location.reload()}>Δοκίμασε ξανά</Button>
      </div>
    );
  }
  return (
    <StudioView
      key={`${boot.episode.id}:${boot.key}`}
      initial={boot.episode}
      notice={boot.notice}
      onSwitch={onSwitch}
    />
  );
};

export const Studio = () => (
  <PresetsProvider>
    <PronunciationProvider>
      <StudioBoot />
    </PronunciationProvider>
  </PresetsProvider>
);
