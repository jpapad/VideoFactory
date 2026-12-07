import {
  ArrowLeft,
  ChefHat,
  ClipboardPaste,
  Lightbulb,
  Link2,
  ListPlus,
  LoaderCircle,
  NotebookPen,
  RefreshCw,
  TriangleAlert,
  WandSparkles,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type Dispatch } from "react";
import { usePresets } from "@/hooks/usePresets";
import { usePronunciations } from "@/hooks/usePronunciations";
import {
  brainstormIdeas,
  fetchLlmStatus,
  fetchRecipe,
  fetchVisualDictionary,
  generateEpisode,
  importRecipeImage,
  type LlmStatus,
} from "@/lib/api-client";
import {
  buildMasterPrompt,
  DEFAULT_PACK_SCENES,
  getPromptVisualTerms,
  MAX_IDEA_LENGTH,
  MAX_PACK_SCENES,
  MAX_REFERENCE_LENGTH,
  MIN_PACK_SCENES,
  normalizeEpisodePack,
  parsePackJson,
  type EpisodePack,
} from "@/lib/episode-pack";
import type { EpisodeAction } from "@/lib/episode-reducer";
import { OVERLAY_CARD_LABELS } from "@/lib/overlay";
import { isHttpUrl, summarizeRecipe, type FetchedRecipe } from "@/lib/recipe";
import { scenesFromDrafts } from "@/lib/scene";
import {
  BLUEPRINTS,
  defaultDurationTarget,
  describeDurationTarget,
  DURATION_TARGET_IDS,
  DURATION_TARGETS,
  getWordBudget,
  planBeats,
  STORY_BLUEPRINTS,
} from "@/lib/story-plan";
import {
  MAX_CATEGORY_LENGTH,
  MAX_EXCLUDED_TITLES,
  type BrainstormResult,
} from "@/lib/brainstorm";
import { readActiveSeries, writeActiveSeries } from "@/lib/series";
import { findPreset } from "@/presets";
import type {
  DurationTargetId,
  Episode,
  PresetId,
  StoryBlueprint,
} from "@/types/episode";
import type { VisualTerm } from "@/types/visual-dictionary";
import { Modal } from "./Modal";
import { SeriesField } from "./SeriesField";
import { Button, CopyButton, FieldLabel, IconButton, Note } from "./ui";

const PROVIDER_LABELS = { anthropic: "Claude", openai: "OpenAI" } as const;

type LoadMode = "replace" | "append";

const GASTRONOMY_ID = "gastronomy-16-9";

const errorMessage = (cause: unknown) =>
  cause instanceof Error ? cause.message : String(cause);

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

function seriesStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export const IdeaDialog = ({
  open,
  onClose,
  episode,
  dispatch,
}: {
  open: boolean;
  onClose: () => void;
  episode: Episode;
  dispatch: Dispatch<EpisodeAction>;
}) => {
  const { presets } = usePresets();
  const { rules } = usePronunciations();
  const [idea, setIdea] = useState("");
  const [presetId, setPresetId] = useState<PresetId>(episode.presetId);
  // Η σειρά του καναλιού όπου μπαίνει το επεισόδιο (και που ακολουθούν οι προτάσεις ιδεών).
  const [seriesId, setSeriesId] = useState<string | undefined>(episode.seriesId);
  // Κάθε φορά που ανοίγει, ο διάλογος ξεκινά από το τρέχον κανάλι και τη σειρά του επεισοδίου.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setPresetId(episode.presetId);
      setSeriesId(episode.seriesId);
    }
  }
  /** Άλλο κανάλι: φορτώνονται οι σειρές του και προτείνεται η ενεργή σειρά του. */
  const chooseChannel = (next: PresetId) => {
    setPresetId(next);
    setSeriesId(
      next === episode.presetId
        ? episode.seriesId
        : readActiveSeries(seriesStorage(), next),
    );
  };
  // Στόχος διάρκειας: Short για τα κάθετα κανάλια, Extended για τα οριζόντια.
  const [durationTarget, setDurationTarget] = useState<DurationTargetId>(() =>
    defaultDurationTarget(findPreset(presets, episode.presetId)),
  );
  const [sceneCount, setSceneCount] = useState(
    () =>
      findPreset(presets, episode.presetId).defaultSceneCount ??
      DURATION_TARGETS[durationTarget].sceneCount ??
      DEFAULT_PACK_SCENES,
  );
  // Κανάλι με προτεινόμενο αριθμό σκηνών (π.χ. Μύθοι & Αλήθειες: 6): μόλις επιλεγεί, τον προτείνει.
  const [sceneCountFor, setSceneCountFor] = useState(presetId);
  if (presetId !== sceneCountFor) {
    setSceneCountFor(presetId);
    const next = findPreset(presets, presetId);
    const target = defaultDurationTarget(next);
    setDurationTarget(target);
    setSceneCount(next.defaultSceneCount ?? DURATION_TARGETS[target].sceneCount);
  }
  const chooseDuration = (id: DurationTargetId) => {
    setDurationTarget(id);
    setSceneCount(DURATION_TARGETS[id].sceneCount);
  };
  const [blueprint, setBlueprint] = useState<StoryBlueprint>("auto");
  const [referenceText, setReferenceText] = useState("");
  // «Τι θα ήθελες να δημιουργήσεις;» (Brainstormer)
  const [categoryPrompt, setCategoryPrompt] = useState("");
  const [ideas, setIdeas] = useState<BrainstormResult | null>(null);
  const [shownTitles, setShownTitles] = useState<string[]>([]);
  const [brainstorming, setBrainstorming] = useState(false);
  const [brainstormError, setBrainstormError] = useState<string | null>(null);
  const brainstormController = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<LlmStatus | null>(null);
  const [visualDictionary, setVisualDictionary] = useState<VisualTerm[]>([]);
  const [generating, setGenerating] = useState(false);
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pack, setPack] = useState<EpisodePack | null>(null);
  const [source, setSource] = useState("");
  const [mode, setMode] = useState<LoadMode>("replace");
  const controller = useRef<AbortController | null>(null);
  // Συνταγή από URL (Recipe URL Importer)
  const [recipeUrl, setRecipeUrl] = useState("");
  const [recipe, setRecipe] = useState<FetchedRecipe | null>(null);
  const [recipeLoading, setRecipeLoading] = useState(false);
  const [recipeError, setRecipeError] = useState<string | null>(null);
  const [usePhoto, setUsePhoto] = useState(true);
  const [photoOnLast, setPhotoOnLast] = useState(false);
  const [applying, setApplying] = useState(false);
  const recipeController = useRef<AbortController | null>(null);
  const preset = findPreset(presets, presetId);
  const isGastronomy =
    preset.id === GASTRONOMY_ID || preset.basedOn === GASTRONOMY_ID;
  // Με συνταγή, η ιδέα μπορεί να μείνει κενή: αρκεί ο τίτλος της συνταγής.
  const effectiveIdea =
    idea.trim() || (recipe ? `Βίντεο συνταγής: ${recipe.title}` : "");
  const ideaIsUrl = !recipe && isHttpUrl(idea);

  const loadRecipe = async (raw: string) => {
    const url = raw.trim();
    if (!isHttpUrl(url)) {
      setRecipeError("Γράψε ένα URL που ξεκινά με http:// ή https://.");
      return;
    }
    recipeController.current?.abort();
    const current = new AbortController();
    recipeController.current = current;
    setRecipeLoading(true);
    setRecipeError(null);
    try {
      const result = await fetchRecipe(url, current.signal);
      setRecipe(result);
      setUsePhoto(Boolean(result.imageUrl));
      setPhotoOnLast(false);
      setIdea((value) =>
        value.trim() === "" || isHttpUrl(value) ? result.title : value,
      );
    } catch (cause) {
      if (!current.signal.aborted) setRecipeError(errorMessage(cause));
    } finally {
      if (recipeController.current === current) setRecipeLoading(false);
    }
  };

  const useIdeaAsUrl = () => {
    const url = idea.trim();
    setRecipeUrl(url);
    setIdea("");
    void loadRecipe(url);
  };

  const clearRecipe = () => {
    recipeController.current?.abort();
    setRecipe(null);
    setRecipeError(null);
    setRecipeLoading(false);
  };

  useEffect(() => {
    if (!open) return;
    fetchLlmStatus().then(setStatus, () => setStatus({ provider: null }));
    // Κάθε άνοιγμα ξαναδιαβάζει το λεξικό, ώστε να ισχύουν αμέσως οι αλλαγές στο «Εικαστικό Λεξικό».
    fetchVisualDictionary().then(setVisualDictionary, () => setVisualDictionary([]));
  }, [open]);

  const close = () => {
    controller.current?.abort();
    recipeController.current?.abort();
    brainstormController.current?.abort();
    onClose();
  };

  const brainstorm = async (more: boolean) => {
    const category = categoryPrompt.trim();
    if (category.length < 2) {
      setBrainstormError("Γράψε τι είδους επεισόδια θέλεις, π.χ. «Παραμύθια για παιδιά».");
      return;
    }
    brainstormController.current?.abort();
    const current = new AbortController();
    brainstormController.current = current;
    setBrainstorming(true);
    setBrainstormError(null);
    const exclude = more ? shownTitles.slice(-MAX_EXCLUDED_TITLES) : [];
    try {
      const result = await brainstormIdeas(
        {
          categoryPrompt: category,
          presetId,
          excludeTitles: exclude,
          ...(seriesId ? { seriesId } : {}),
        },
        current.signal,
      );
      setIdeas(result);
      const titles = result.suggestions.map((item) => item.title);
      setShownTitles((previous) =>
        (more ? [...previous, ...titles] : titles).slice(-MAX_EXCLUDED_TITLES),
      );
    } catch (cause) {
      if (!current.signal.aborted) setBrainstormError(errorMessage(cause));
    } finally {
      if (brainstormController.current === current) setBrainstorming(false);
    }
  };

  const pickSuggestion = (title: string, suggested: StoryBlueprint) => {
    setIdea(title);
    setBlueprint(suggested);
  };

  const planRequest = {
    preset,
    sceneCount,
    recipe,
    visualDictionary,
    durationTarget,
    blueprint,
    referenceText,
  };
  const masterPrompt = () =>
    buildMasterPrompt({
      idea: effectiveIdea || "(γράψε εδώ την ιδέα του επεισοδίου)",
      ...planRequest,
    });
  const visualMatches = getPromptVisualTerms({
    idea: effectiveIdea,
    ...planRequest,
  });
  const budget = getWordBudget(durationTarget, sceneCount);
  const beatPlan = planBeats(blueprint, sceneCount);

  const generate = async () => {
    const current = new AbortController();
    controller.current = current;
    setGenerating(true);
    setError(null);
    try {
      const result = await generateEpisode(
        {
          idea: effectiveIdea,
          presetId,
          sceneCount,
          durationTarget,
          blueprint,
          ...(referenceText.trim() ? { referenceText: referenceText.trim() } : {}),
          ...(recipe ? { recipe } : {}),
        },
        current.signal,
      );
      setPack(result.pack);
      setSource(
        PROVIDER_LABELS[result.provider as keyof typeof PROVIDER_LABELS] ??
          result.provider,
      );
    } catch (cause) {
      if (!current.signal.aborted) {
        setError(errorMessage(cause));
      }
    } finally {
      setGenerating(false);
    }
  };

  const loadPasted = () => {
    setError(null);
    try {
      setPack(normalizeEpisodePack(parsePackJson(pasted), preset, rules ?? []));
      setSource("JSON από το Claude");
    } catch (cause) {
      setError(errorMessage(cause));
    }
  };

  const wantsPhoto = Boolean(recipe?.imageUrl) && usePhoto;

  const load = async () => {
    if (!pack) return;
    setError(null);
    let photoUrl: string | null = null;
    if (recipe && wantsPhoto) {
      setApplying(true);
      try {
        photoUrl = await importRecipeImage(recipe.imageUrl);
      } catch (cause) {
        setError(
          `Η φωτογραφία του άρθρου δεν κατέβηκε: ${errorMessage(cause)} Ξεμάρκαρε τη «Χρήση φωτογραφίας άρθρου» για να συνεχίσεις χωρίς αυτήν.`,
        );
        return;
      } finally {
        setApplying(false);
      }
    }
    const firstOrder = mode === "replace" ? 0 : episode.scenes.length;
    const scenes = scenesFromDrafts(pack.scenes, firstOrder);
    if (photoUrl && scenes.length > 0) {
      scenes[0] = { ...scenes[0], imageUrl: photoUrl };
      const last = scenes.length - 1;
      if (photoOnLast && last > 0) {
        scenes[last] = { ...scenes[last], imageUrl: photoUrl };
      }
    }
    dispatch({
      type: "load-pack",
      title: pack.title,
      presetId,
      scenes,
      seo: pack.seo,
      mode,
      // Με αντικατάσταση, το επεισόδιο μπαίνει στη σειρά που διαλέχτηκε εδώ.
      ...(mode === "replace" ? { seriesId: seriesId ?? null } : {}),
    });
    setPack(null);
    setPasted("");
    setRecipe(null);
    setRecipeUrl("");
    onClose();
  };

  const photoOptions = recipe?.imageUrl ? (
    <fieldset className="space-y-1" data-recipe-photo>
      <legend className="sr-only">Φωτογραφία άρθρου</legend>
      <label className="flex min-h-9 items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-accent"
          checked={usePhoto}
          onChange={(event) => setUsePhoto(event.target.checked)}
        />
        Χρήση φωτογραφίας άρθρου στην 1η σκηνή
      </label>
      <label className="flex min-h-9 items-center gap-2 pl-6 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-accent"
          checked={photoOnLast}
          disabled={!usePhoto}
          onChange={(event) => setPhotoOnLast(event.target.checked)}
        />
        και στην τελευταία σκηνή
      </label>
    </fieldset>
  ) : null;

  const footer = pack ? (
    <>
      <Button onClick={() => setPack(null)}>
        <ArrowLeft className="size-4" aria-hidden />
        Πίσω
      </Button>
      <Button
        variant="primary"
        disabled={applying}
        onClick={() => void load()}
      >
        {applying ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
        ) : (
          <ListPlus className="size-4" aria-hidden />
        )}
        {applying ? "Κατέβασμα φωτογραφίας…" : "Φόρτωση στο Studio"}
      </Button>
    </>
  ) : null;

  return (
    <Modal
      open={open}
      onClose={close}
      title="Δημιουργία από Ιδέα"
      help="idea-recipe-url"
      description="Από μια ιδέα σε έτοιμο επεισόδιο: σκηνές, εκφώνηση, Midjourney prompts, κάρτες, SEO και άρθρο."
      footer={footer}
    >
      {pack ? (
        <div className="space-y-4">
          <div>
            <p className="text-lg font-extrabold">{pack.title}</p>
            <p className="text-sm text-muted">
              {pack.scenes.length} σκηνές · {source} · SEO με{" "}
              {pack.seo.youtubeTitles.length} τίτλους και {pack.seo.tags.length}{" "}
              tags
              {pack.seo.blogArticleMarkdown ? " · άρθρο" : ""}
            </p>
          </div>
          <fieldset className="space-y-1.5">
            <legend className="mb-1 text-sm font-bold">Πώς φορτώνεται</legend>
            {(
              [
                [
                  "replace",
                  "Νέο επεισόδιο: αντικαθιστά τίτλο, κανάλι και σκηνές",
                ],
                [
                  "append",
                  `Προσθήκη των σκηνών μετά τις ${episode.scenes.length} υπάρχουσες`,
                ],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className="flex min-h-9 items-center gap-2 text-sm"
              >
                <input
                  type="radio"
                  name="pack-mode"
                  className="size-4 accent-accent"
                  checked={mode === value}
                  onChange={() => setMode(value)}
                />
                {label}
              </label>
            ))}
            {mode === "replace" && episode.scenes.length > 0 ? (
              <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
                Οι σημερινές {episode.scenes.length} σκηνές, μαζί με εικόνες και
                ήχο, θα φύγουν από το επεισόδιο. Η μουσική υπόκρουση μένει.
              </Note>
            ) : null}
          </fieldset>
          {recipe ? (
            <div className="space-y-2 rounded-xl border border-line p-3">
              <p className="flex items-center gap-2 text-sm">
                <ChefHat className="size-4 shrink-0 text-accent" aria-hidden />
                <span className="min-w-0 break-words">
                  Από τη συνταγή «{recipe.title}» ({hostOf(recipe.sourceUrl)})
                </span>
              </p>
              {photoOptions}
            </div>
          ) : null}
          {error ? (
            <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
              {error}
            </Note>
          ) : null}
          <ol className="space-y-2">
            {pack.scenes.map((scene, index) => (
              <li
                key={index}
                className="rounded-xl border border-line bg-ground p-3"
              >
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-extrabold text-accent tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 font-bold break-words">
                    {scene.title}
                  </span>
                  {scene.overlayCard ? (
                    <span className="rounded-full border border-line-strong px-2 py-0.5 text-xs text-muted">
                      {OVERLAY_CARD_LABELS[scene.overlayCard.type].split(" (")[0]}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-sm leading-relaxed">
                  {scene.narrationText}
                </p>
                {scene.imagePrompt ? (
                  <p className="mt-1 line-clamp-2 font-mono text-xs text-muted">
                    {scene.imagePrompt}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="space-y-5">
          <div>
            <FieldLabel htmlFor="idea-preset">Κανάλι</FieldLabel>
            <select
              id="idea-preset"
              className="field min-h-11"
              value={presetId}
              onChange={(event) => chooseChannel(event.target.value)}
            >
              {presets.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>
          <SeriesField
            key={presetId}
            id="idea-series"
            label="Σειρά"
            hint="προαιρετικά· οι ιδέες και το επεισόδιο μπαίνουν σε αυτήν"
            channelId={presetId}
            value={seriesId}
            onChange={(next) => {
              setSeriesId(next);
              writeActiveSeries(seriesStorage(), presetId, next);
            }}
          />

          <section
            aria-labelledby="brainstorm-heading"
            className="space-y-3 rounded-xl border border-line p-4"
            data-brainstorm
          >
            <h3
              id="brainstorm-heading"
              className="flex items-center gap-2 text-sm font-bold"
            >
              <Lightbulb className="size-4 text-accent" aria-hidden />
              Τι θα ήθελες να δημιουργήσεις;
            </h3>
            <div className="flex flex-col gap-2 sm:flex-row">
              <label htmlFor="brainstorm-category" className="sr-only">
                Είδος ή κατηγορία επεισοδίων
              </label>
              <input
                id="brainstorm-category"
                className="field min-h-11 w-full min-w-0 sm:flex-1"
                maxLength={MAX_CATEGORY_LENGTH}
                placeholder="π.χ. Παραμύθια για παιδιά, Μύθοι & αλήθειες, Facts τεχνολογίας"
                value={categoryPrompt}
                onChange={(event) => setCategoryPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void brainstorm(false);
                  }
                }}
              />
              <Button
                className="shrink-0"
                disabled={brainstorming || categoryPrompt.trim().length < 2}
                onClick={() => void brainstorm(false)}
              >
                {brainstorming ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Lightbulb className="size-4" aria-hidden />
                )}
                {brainstorming ? "Σκέφτομαι…" : "Πρότεινέ μου ιδέες"}
              </Button>
            </div>
            {brainstormError ? (
              <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
                {brainstormError}
              </Note>
            ) : null}
            {ideas ? (
              <div className="space-y-2">
                {ideas.notice ? (
                  <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
                    {ideas.notice}
                  </Note>
                ) : null}
                <ul className="grid gap-2 sm:grid-cols-2" data-suggestions>
                  {ideas.suggestions.map((item) => {
                    const selected = idea.trim() === item.title;
                    return (
                      <li key={item.title}>
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            pickSuggestion(item.title, item.suggestedBlueprint)
                          }
                          className={`h-full w-full rounded-lg border p-3 text-left transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-accent ${
                            selected
                              ? "border-accent bg-accent/10"
                              : "border-line bg-ground"
                          }`}
                        >
                          <span className="block font-bold break-words">
                            {item.title}
                          </span>
                          <span className="mt-1 block text-sm text-muted">
                            {item.hook}
                          </span>
                          <span className="mt-2 inline-block rounded-full border border-line-strong px-2 py-0.5 text-xs text-muted">
                            {BLUEPRINTS[item.suggestedBlueprint].label}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted">
                    {ideas.source === "llm"
                      ? `Προτάσεις από ${status?.provider ? PROVIDER_LABELS[status.provider] : "το LLM"}.`
                      : "Έτοιμες προτάσεις (χωρίς API key)."}{" "}
                    Με κλικ, μια πρόταση γίνεται το θέμα του επεισοδίου.
                  </span>
                  <Button
                    className="min-h-9 px-3"
                    disabled={brainstorming}
                    onClick={() => void brainstorm(true)}
                  >
                    <RefreshCw className="size-4" aria-hidden />
                    Άλλες προτάσεις
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted">
                Γράψε ένα είδος ή μια κατηγορία και πάρε 6 έτοιμες ιδέες
                επεισοδίων για το κανάλι. Ή γράψε κατευθείαν το θέμα σου
                παρακάτω.
              </p>
            )}
          </section>

          <div>
            <FieldLabel
              htmlFor="idea-text"
              hint={`${idea.length} / ${MAX_IDEA_LENGTH}`}
            >
              Θέμα / Τίτλος Επεισοδίου
            </FieldLabel>
            <textarea
              id="idea-text"
              data-autofocus
              className="field min-h-20 resize-y"
              rows={2}
              maxLength={MAX_IDEA_LENGTH}
              placeholder="π.χ. Η Χιονάτη και οι 7 νάνοι · Το Πολυτεχνείο · Κρητικός ντάκος (ή επικόλλησε το URL μιας συνταγής)"
              value={idea}
              onChange={(event) => setIdea(event.target.value)}
              onPaste={(event) => {
                // Επικόλληση URL σε άδεια Ιδέα: φορτώνεται ως συνταγή.
                const text = event.clipboardData.getData("text").trim();
                if (idea.trim() === "" && isHttpUrl(text)) {
                  event.preventDefault();
                  setRecipeUrl(text);
                  void loadRecipe(text);
                }
              }}
            />
            {ideaIsUrl ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted">
                  Η ιδέα είναι ένα URL.
                </span>
                <Button onClick={useIdeaAsUrl} disabled={recipeLoading}>
                  <Link2 className="size-4" aria-hidden />
                  Φόρτωση ως συνταγή
                </Button>
              </div>
            ) : null}
          </div>

          <section
            aria-labelledby="production-heading"
            className="space-y-4 rounded-xl border border-line p-4"
          >
            <h3 id="production-heading" className="text-sm font-bold">
              Ρυθμίσεις Παραγωγής
            </h3>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
              <div>
                <FieldLabel
                  htmlFor="idea-duration"
                  hint={`≈ ${budget.perSceneMin}–${budget.perSceneMax} λέξεις ανά σκηνή`}
                >
                  Στόχος Διάρκειας
                </FieldLabel>
                <select
                  id="idea-duration"
                  className="field min-h-11"
                  value={durationTarget}
                  onChange={(event) =>
                    chooseDuration(event.target.value as DurationTargetId)
                  }
                >
                  {DURATION_TARGET_IDS.map((id) => (
                    <option key={id} value={id}>
                      {describeDurationTarget(id)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <FieldLabel htmlFor="idea-scenes">Σκηνές</FieldLabel>
                <input
                  id="idea-scenes"
                  type="number"
                  className="field min-h-11 tabular-nums"
                  min={MIN_PACK_SCENES}
                  max={MAX_PACK_SCENES}
                  value={sceneCount}
                  onChange={(event) => {
                    const value = Math.round(Number(event.target.value));
                    if (Number.isFinite(value) && value > 0) setSceneCount(value);
                  }}
                  onBlur={() =>
                    setSceneCount((value) =>
                      Math.min(MAX_PACK_SCENES, Math.max(MIN_PACK_SCENES, value)),
                    )
                  }
                />
              </div>
            </div>
            <div>
              <FieldLabel htmlFor="idea-blueprint">
                Δομή Αφήγησης (Blueprint)
              </FieldLabel>
              <select
                id="idea-blueprint"
                className="field min-h-11"
                value={blueprint}
                onChange={(event) =>
                  setBlueprint(event.target.value as StoryBlueprint)
                }
              >
                {STORY_BLUEPRINTS.map((id) => (
                  <option key={id} value={id}>
                    {BLUEPRINTS[id].label}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-muted">
                {BLUEPRINTS[blueprint].description}
              </p>
              {beatPlan.length > 0 ? (
                <ol
                  className="mt-2 flex flex-wrap gap-1.5 text-xs"
                  data-beat-plan
                >
                  {beatPlan.map((entry) => (
                    <li
                      key={entry.from}
                      className="rounded-full border border-line-strong px-2 py-0.5"
                    >
                      <span className="font-bold">
                        {entry.beats.map((beat) => beat.label).join(" + ")}
                      </span>{" "}
                      <span className="text-muted tabular-nums">
                        {entry.from === entry.to
                          ? `σκ. ${entry.from}`
                          : `σκ. ${entry.from}–${entry.to}`}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
            <details
              className="rounded-lg border border-line p-3"
              open={referenceText !== "" ? true : undefined}
            >
              <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold">
                <NotebookPen className="size-4 text-accent" aria-hidden />
                Κείμενο Αναφοράς / Σημειώσεις (προαιρετικό)
              </summary>
              <div className="mt-3">
                <FieldLabel
                  htmlFor="idea-reference"
                  hint={`${referenceText.length} / ${MAX_REFERENCE_LENGTH}`}
                >
                  Σημειώσεις ή κείμενο πηγής
                </FieldLabel>
                <textarea
                  id="idea-reference"
                  className="field min-h-28 resize-y text-sm"
                  rows={5}
                  maxLength={MAX_REFERENCE_LENGTH}
                  placeholder="Επικόλλησε ένα άρθρο, σημειώσεις ή γεγονότα. Το σενάριο θα βασιστεί σε αυτά, χωρίς να τα αντιγράψει."
                  value={referenceText}
                  onChange={(event) => setReferenceText(event.target.value)}
                />
              </div>
            </details>
            <p className="text-xs text-muted">
              Αυτόματες κάρτες: Intro bumper (ή κάρτα τίτλου) στην 1η σκηνή,
              «Βήμα 1, 2, 3…» στις συνταγές και Κάρτα κλεισίματος στην
              τελευταία, με το στυλ καρτών του καναλιού.
            </p>
          </section>

          <section
            aria-labelledby="recipe-heading"
            className="space-y-3 rounded-xl border border-line p-4"
          >
            <h3
              id="recipe-heading"
              className="flex items-center gap-2 text-sm font-bold"
            >
              <ChefHat className="size-4 text-accent" aria-hidden />
              Συνταγή από URL
            </h3>
            <div>
              <FieldLabel htmlFor="recipe-url">
                URL Συνταγής (προαιρετικό)
              </FieldLabel>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="recipe-url"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  className="field min-h-11 w-full min-w-0 sm:flex-1"
                  placeholder="https://…"
                  value={recipeUrl}
                  onChange={(event) => setRecipeUrl(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      void loadRecipe(recipeUrl);
                    }
                  }}
                />
                <Button
                  className="shrink-0"
                  disabled={recipeLoading || recipeUrl.trim() === ""}
                  onClick={() => void loadRecipe(recipeUrl)}
                >
                  {recipeLoading ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Link2 className="size-4" aria-hidden />
                  )}
                  {recipeLoading ? "Φόρτωση…" : "Φόρτωση από URL"}
                </Button>
              </div>
            </div>
            {recipeError ? (
              <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
                {recipeError}
              </Note>
            ) : null}
            {recipe ? (
              <div className="space-y-3">
                <div
                  className="flex items-start gap-3 rounded-lg bg-ground p-3"
                  data-recipe-summary
                >
                  {recipe.imageUrl ? (
                    // Εξωτερική εικόνα του άρθρου, μόνο για προεπισκόπηση.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={recipe.imageUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="size-16 shrink-0 rounded-md object-cover"
                    />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <p className="font-bold break-words">{recipe.title}</p>
                    <p className="text-sm text-muted">
                      {summarizeRecipe(recipe)}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {hostOf(recipe.sourceUrl)} ·{" "}
                      {recipe.source === "json-ld"
                        ? "δομημένη συνταγή (Schema.org)"
                        : "από το κείμενο της σελίδας"}
                    </p>
                  </div>
                  <IconButton label="Αφαίρεση συνταγής" onClick={clearRecipe}>
                    <X className="size-4" aria-hidden />
                  </IconButton>
                </div>
                {recipe.ingredients.length > 0 ||
                recipe.instructions.length > 0 ? (
                  <details className="text-sm">
                    <summary className="cursor-pointer font-bold">
                      Υλικά και βήματα
                    </summary>
                    {recipe.ingredients.length > 0 ? (
                      <ul className="mt-2 list-disc space-y-0.5 pl-5">
                        {recipe.ingredients.map((item, index) => (
                          <li key={index}>{item}</li>
                        ))}
                      </ul>
                    ) : null}
                    {recipe.instructions.length > 0 ? (
                      <ol className="mt-2 list-decimal space-y-1 pl-5">
                        {recipe.instructions.map((step, index) => (
                          <li key={index}>{step}</li>
                        ))}
                      </ol>
                    ) : null}
                  </details>
                ) : null}
                {recipe.ingredients.length === 0 ||
                recipe.instructions.length === 0 ? (
                  <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
                    Η σελίδα δεν έχει πλήρη λίστα υλικών ή βημάτων· θα
                    χρησιμοποιηθεί και το κείμενο του άρθρου. Έλεγξε τις
                    ποσότητες στην προεπισκόπηση.
                  </Note>
                ) : null}
                {!isGastronomy &&
                presets.some((option) => option.id === GASTRONOMY_ID) ? (
                  <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
                    Οι κάρτες υλικών και βημάτων ταιριάζουν στο κανάλι
                    Γαστρονομίας.
                    <Button
                      className="min-h-9 px-3"
                      onClick={() => chooseChannel(GASTRONOMY_ID)}
                    >
                      Χρήση Γαστρονομίας
                    </Button>
                  </div>
                ) : null}
                {photoOptions}
                <p className="text-xs text-muted">
                  Τα υλικά, οι ποσότητες και τα βήματα περνούν αυτούσια στο
                  1-Click και στο Master Prompt.
                </p>
              </div>
            ) : (
              <p className="text-xs text-muted">
                Βάλε τη διεύθυνση μιας σελίδας συνταγής, ή επικόλλησέ την
                κατευθείαν στο «Θέμα». Το επεισόδιο θα ακολουθεί πιστά τα
                υλικά, τις ποσότητες και τα βήματά της.
              </p>
            )}
          </section>

          {visualMatches.length > 0 ? (
            <p className="text-xs text-muted" data-visual-matches>
              Εικαστικό Λεξικό: οι περιγραφές για{" "}
              {visualMatches.map((item) => `«${item.term}»`).join(", ")} περνούν
              στο prompt, για ακριβή Midjourney prompts.
            </p>
          ) : null}

          <section className="space-y-2 rounded-xl border border-line p-4">
            <h3 className="text-sm font-bold">1. Με ένα κλικ (API)</h3>
            {status?.provider ? (
              <p className="text-sm text-muted">
                Με {PROVIDER_LABELS[status.provider]} ({status.model}). Μπορεί
                να πάρει έως ένα-δύο λεπτά.
              </p>
            ) : (
              <p className="text-sm text-muted">
                Χρειάζεται <code>ANTHROPIC_API_KEY</code> ή{" "}
                <code>OPENAI_API_KEY</code> στο <code>.env.local</code>. Χωρίς
                κλειδί, χρησιμοποίησε τον τρόπο 2 παρακάτω.
              </p>
            )}
            <Button
              variant="primary"
              disabled={
                generating ||
                recipeLoading ||
                !status?.provider ||
                effectiveIdea.length < 3
              }
              onClick={() => void generate()}
            >
              {generating ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden />
              ) : (
                <WandSparkles className="size-4" aria-hidden />
              )}
              {generating ? "Δημιουργία…" : "Δημιουργία επεισοδίου"}
            </Button>
          </section>

          <section className="space-y-3 rounded-xl border border-line p-4">
            <h3 className="text-sm font-bold">
              2. Δωρεάν με το Claude Pro (χωρίς API)
            </h3>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
              <li>
                Αντέγραψε το Master Prompt (περιέχει την ιδέα και το JSON
                schema).
              </li>
              <li>Επικόλλησέ το σε μια συζήτηση στο claude.ai.</li>
              <li>Αντέγραψε όλη την απάντηση και επικόλλησέ την εδώ.</li>
            </ol>
            <CopyButton
              text={masterPrompt}
              label="Αντιγραφή Master Prompt"
              disabled={recipeLoading}
            />
            <div>
              <FieldLabel htmlFor="idea-json">Επικόλληση JSON</FieldLabel>
              <textarea
                id="idea-json"
                className="field min-h-28 resize-y font-mono text-xs"
                rows={5}
                placeholder='{ "title": "…", "scenes": [ … ], "seo": { … } }'
                value={pasted}
                onChange={(event) => setPasted(event.target.value)}
              />
            </div>
            <Button
              disabled={pasted.trim() === "" || rules === null}
              onClick={loadPasted}
            >
              <ClipboardPaste className="size-4" aria-hidden />
              Έλεγχος & προεπισκόπηση
            </Button>
          </section>

          {error ? (
            <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
              {error}
            </Note>
          ) : null}
        </div>
      )}
    </Modal>
  );
};
