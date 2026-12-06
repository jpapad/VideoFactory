import { z } from "zod";
import type {
  ChannelPreset,
  DurationTargetId,
  EpisodeSeo,
  MotionType,
  SceneOverlayCard,
  StoryBlueprint,
} from "../types/episode";
import type { PronunciationRule } from "../types/pronunciation";
import { MAX_IMAGE_PROMPT_LENGTH, MAX_TEXT_LENGTH } from "./episode-schema";
import { normalizeOverlayCard, OVERLAY_CARD_TYPES } from "./overlay";
import { applyPronunciationDictionary } from "./pronunciation";
import { formatRecipePromptText, type RecipeData } from "./recipe";
import {
  findVisualTerms,
  formatVisualDictionaryPrompt,
} from "./visual-dictionary";
import type { VisualTerm } from "../types/visual-dictionary";
import { getOutroConfig } from "./card-theme";
import {
  formatBlueprintPrompt,
  formatDurationPrompt,
  getWordBudget,
} from "./story-plan";
import {
  cleanTitle,
  MOTION_CYCLE,
  WORDS_PER_SECOND,
  type SceneDraft,
} from "./script-split";

export const MIN_PACK_SCENES = 3;
/** Ως το Full Video (8–10 λεπτά, ~36 σκηνές), με λίγο περιθώριο. */
export const MAX_PACK_SCENES = 40;
export const DEFAULT_PACK_SCENES = 8;
export const MAX_IDEA_LENGTH = 4000;
/** Κείμενο Αναφοράς / Σημειώσεις: αρκετό για ένα άρθρο ή λίγες σελίδες σημειώσεων. */
export const MAX_REFERENCE_LENGTH = 12_000;

const MOTIONS = ["zoom-in", "zoom-out", "pan-left", "pan-right"] as const;

/**
 * Το σχήμα που ζητάμε από το LLM (structured output). Όλα τα πεδία είναι υποχρεωτικά, με κενά
 * strings και λίστες όπου δεν χρειάζονται, γιατί έτσι το δέχεται το strict mode.
 */
export const episodePackLlmSchema = z.strictObject({
  title: z.string(),
  scenes: z.array(
    z.strictObject({
      title: z.string(),
      narrationText: z.string(),
      ttsText: z.string(),
      imagePrompt: z.string(),
      motionType: z.enum(MOTIONS),
      overlayCard: z.strictObject({
        type: z.enum(OVERLAY_CARD_TYPES),
        heading: z.string(),
        subheading: z.string(),
        items: z.array(z.string()),
      }),
    }),
  ),
  seo: z.strictObject({
    youtubeTitles: z.array(z.string()),
    description: z.string(),
    tags: z.array(z.string()),
    thumbnailPrompt: z.string(),
    blogArticleMarkdown: z.string(),
  }),
});

/**
 * Το ίδιο, πιο ανεκτικό, για JSON που επικολλά ο χρήστης από το claude.ai: προαιρετικά πεδία,
 * και άγνωστη κίνηση ή κάρτα δεν απορρίπτει όλο το επεισόδιο.
 */
const text = z.string().catch("");
const packInputSchema = z.object({
  title: text.default(""),
  scenes: z
    .array(
      z.object({
        title: text.default(""),
        narrationText: z.string(),
        ttsText: text.default(""),
        imagePrompt: text.default(""),
        motionType: z.enum(MOTIONS).optional().catch(undefined),
        overlayCard: z
          .object({
            type: z.enum(OVERLAY_CARD_TYPES).catch("none"),
            heading: text.optional(),
            subheading: text.optional(),
            items: z.array(z.string()).catch([]).optional(),
          })
          .optional()
          .catch(undefined),
      }),
    )
    .min(1, "Το επεισόδιο δεν έχει σκηνές"),
  seo: z
    .object({
      youtubeTitles: z.array(z.string()).catch([]).default([]),
      description: text.default(""),
      tags: z.array(z.string()).catch([]).default([]),
      thumbnailPrompt: text.default(""),
      blogArticleMarkdown: text.optional(),
    })
    .optional(),
});

export type EpisodePackInput = z.input<typeof packInputSchema>;

export interface PackSceneDraft extends SceneDraft {
  imagePrompt: string;
  overlayCard?: SceneOverlayCard;
}

export interface EpisodePack {
  title: string;
  scenes: PackSceneDraft[];
  seo: EpisodeSeo;
}

/** Χωρίς παραμέτρους Midjourney (--ar, --v, ...): τις βάζει το στυλ του καναλιού. */
function stripMidjourneyParameters(prompt: string): string {
  return prompt.replace(/\s--[a-z]+(\s+[^\s-][^\s]*)?/gi, "").trim();
}

/** Prompt + στυλ καναλιού, χωρίς να μπει το στυλ δύο φορές. */
export function withStyleSuffix(
  prompt: string,
  suffix: string | undefined,
): string {
  const clean = prompt.replace(/\s+/gu, " ").trim();
  const style = suffix?.replace(/\s+/gu, " ").trim();
  // Χωρίς στυλ καναλιού, ή αν το έχει ήδη, το prompt μένει όπως είναι (μαζί με τις παραμέτρους).
  if (!style || clean.includes(style)) return clean;
  const base = stripMidjourneyParameters(clean);
  if (!base) return style;
  return `${base.replace(/[\s,.;]+$/u, "")}, ${style}`;
}

const clip = (value: string, max: number) =>
  value.replace(/\s+/gu, " ").trim().slice(0, max);

/** Ετικέτες YouTube: χωρίς διπλές και έως 500 χαρακτήρες συνολικά. */
function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  let total = 0;
  for (const raw of tags) {
    const tag = clip(raw.replace(/^#/, ""), 100);
    const key = tag.toLocaleLowerCase("el");
    if (!tag || seen.has(key) || total + tag.length > 500) continue;
    seen.add(key);
    result.push(tag);
    total += tag.length + 1;
  }
  return result.slice(0, 40);
}

/**
 * Από ό,τι επέστρεψε το LLM ή επικόλλησε ο χρήστης σε επεισόδιο έτοιμο για το Studio:
 * λεξικό προφοράς στο ttsText, στυλ καναλιού στα prompts, έγκυρες κάρτες και κινήσεις.
 */
export function normalizeEpisodePack(
  input: unknown,
  preset: ChannelPreset,
  rules: readonly PronunciationRule[],
): EpisodePack {
  const parsed = packInputSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(
      `Το JSON δεν έχει τη σωστή μορφή (${issue.path.join(".") || "ρίζα"}: ${issue.message}).`,
    );
  }
  const { title, scenes, seo } = parsed.data;

  const drafts = scenes
    .filter((scene) => scene.narrationText.trim() !== "")
    .slice(0, MAX_PACK_SCENES)
    .map((scene, index): PackSceneDraft => {
      const narrationText = clip(scene.narrationText, MAX_TEXT_LENGTH);
      const spoken = clip(scene.ttsText || narrationText, MAX_TEXT_LENGTH);
      const words = narrationText.split(" ").filter(Boolean).length;
      const motionType: MotionType =
        scene.motionType ?? MOTION_CYCLE[index % MOTION_CYCLE.length];
      return {
        title: cleanTitle(scene.title, narrationText),
        narrationText,
        ttsText: applyPronunciationDictionary(spoken, rules),
        motionType,
        durationInSeconds: Math.max(
          2,
          Math.round((words / WORDS_PER_SECOND) * 10) / 10,
        ),
        imagePrompt: withStyleSuffix(
          scene.imagePrompt,
          preset.midjourneyStyleSuffix,
        ).slice(0, MAX_IMAGE_PROMPT_LENGTH),
        overlayCard: normalizeOverlayCard(
          scene.overlayCard && {
            type: scene.overlayCard.type,
            heading: scene.overlayCard.heading,
            subheading: scene.overlayCard.subheading,
            items: scene.overlayCard.items,
          },
        ),
      };
    });
  if (drafts.length === 0) {
    throw new Error("Καμία σκηνή δεν έχει κείμενο αφήγησης.");
  }
  applyChannelOutro(drafts, preset);

  const article = seo?.blogArticleMarkdown?.trim();
  return {
    title: clip(title, 300) || drafts[0].title,
    scenes: drafts,
    seo: {
      youtubeTitles: (seo?.youtubeTitles ?? [])
        .map((t) => clip(t, 100))
        .filter(Boolean)
        .slice(0, 10),
      description: (seo?.description ?? "").trim().slice(0, 5000),
      tags: normalizeTags(seo?.tags ?? []),
      thumbnailPrompt: withStyleSuffix(
        seo?.thumbnailPrompt ?? "",
        preset.midjourneyStyleSuffix,
      ).slice(0, MAX_IMAGE_PROMPT_LENGTH),
      ...(article ? { blogArticleMarkdown: article.slice(0, 30_000) } : {}),
    },
  };
}

/**
 * Κάρτα Outro του καναλιού: με «αυτόματη προσθήκη», η τελευταία σκηνή έχει πάντα κάρτα
 * κλεισίματος. Αν το κανάλι έχει δικό του τίτλο, ο τίτλος της σκηνής μένει κενός ώστε να
 * εμφανιστεί αυτός· το «επόμενο βίντεο» (subheading) του LLM μένει.
 */
function applyChannelOutro(drafts: PackSceneDraft[], preset: ChannelPreset): void {
  const outro = getOutroConfig(preset);
  if (!outro?.enabledByDefault) return;
  const last = drafts[drafts.length - 1];
  const current = last.overlayCard?.type === "end-screen-cta" ? last.overlayCard : undefined;
  last.overlayCard = normalizeOverlayCard({
    type: "end-screen-cta",
    heading: outro.title?.trim() ? "" : current?.heading,
    subheading: current?.subheading,
  });
}

/**
 * Διαβάζει JSON που επικολλήθηκε από chat: αγνοεί ```json fences και κείμενο πριν ή μετά.
 */
export function parsePackJson(raw: string): unknown {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error(
      "Δεν βρέθηκε JSON. Επικόλλησε ολόκληρη την απάντηση, από το { έως το }.",
    );
  }
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Το JSON δεν διαβάζεται (${detail}). Μήπως κόπηκε η απάντηση;`,
    );
  }
}

// --- Prompt

export interface EpisodePackRequest {
  idea: string;
  preset: ChannelPreset;
  sceneCount: number;
  /** Συνταγή από URL: η μοναδική πηγή για υλικά, ποσότητες, βήματα και χρόνους. */
  recipe?: RecipeData | null;
  /**
   * Το Εικαστικό Λεξικό. Μπαίνουν στο prompt μόνο οι όροι που εμφανίζονται στην ιδέα ή στη
   * συνταγή, ώστε τα imagePrompt να έχουν ακριβείς περιγραφές.
   */
  visualDictionary?: readonly VisualTerm[];
  /** Στόχος διάρκειας: λέξεις ανά σκηνή και σύνολο. Χωρίς αυτόν, το prompt είναι όπως πριν. */
  durationTarget?: DurationTargetId | null;
  /** Δομή αφήγησης. «auto» ή κενό: τη δομή την ορίζει το κανάλι. */
  blueprint?: StoryBlueprint | null;
  /** Σημειώσεις ή κείμενο του χρήστη, πάνω στο οποίο βασίζεται το σενάριο. */
  referenceText?: string | null;
}

/** Οι όροι του Εικαστικού Λεξικού που αφορούν αυτή την ιδέα (και τη συνταγή της). */
export function getPromptVisualTerms(request: EpisodePackRequest): VisualTerm[] {
  if (!request.visualDictionary?.length) return [];
  const text = [
    request.idea,
    request.recipe ? formatRecipePromptText(request.recipe) : "",
    request.referenceText ?? "",
  ].join("\n");
  return findVisualTerms(text, request.visualDictionary);
}

const isGastronomy = (preset: ChannelPreset) =>
  preset.id === "gastronomy-16-9" || preset.basedOn === "gastronomy-16-9";

/**
 * Αν το επεισόδιο είναι συνταγή (κάρτες υλικών και βημάτων, άρθρο-συνταγή): με συνταγή από URL,
 * με τη δομή «Συνταγή / Βήμα-Βήμα», ή στο κανάλι Γαστρονομίας όταν δεν έχει διαλεχτεί άλλη δομή.
 */
function isRecipeEpisode(request: EpisodePackRequest): boolean {
  const blueprint = request.blueprint ?? "auto";
  if (request.recipe || blueprint === "recipe-steps") return true;
  return blueprint === "auto" && isGastronomy(request.preset);
}

/** Η κάρτα κλεισίματος: όπως πάντα, ή με το Outro του καναλιού όταν έχει δικό του τίτλο. */
function outroGuidance(preset: ChannelPreset): string {
  const outro = getOutroConfig(preset);
  if (outro?.enabledByDefault && outro.title?.trim()) {
    return `- The last scene uses "end-screen-cta" with heading "" (the app shows the channel's own outro), subheading = a teaser for a related next episode (max 8 words), or "". The app adds the channel name.`;
  }
  return `- The last scene uses "end-screen-cta": heading = a short invitation to subscribe that fits the episode (max 8 words), subheading = a teaser for a related next episode (max 8 words), or "". The app adds the channel name.`;
}

function overlayGuidance(
  preset: ChannelPreset,
  recipeMode: boolean,
  namedSteps = false,
): string {
  const scene1 = preset.logoUrl
    ? `- Scene 1 uses "intro-bumper" (the channel's animated logo and name come from the app): heading = the episode title, subheading = place, era or a short tagline.`
    : `- Scene 1 uses "title-card": heading = the episode title, subheading = place, era or a short tagline.`;
  const common = `${scene1}
- Use "lower-third" to introduce a person, place or date (heading = name, subheading = role, place or year).
- Use "fact-callout" once or twice for the most striking number, date or quote${isGastronomy(preset) ? ", or for the secret of success" : ""}: heading = the fact itself in at most 10 words, starting with the number when there is one (e.g. "1.200 χρόνια ιστορίας"); subheading = a 1-3 word badge such as "Ήξερες ότι;", "Μυστικό επιτυχίας" or the source.
${outroGuidance(preset)}
- Every other scene uses "none". For any field a card does not need, use "" or [].`;
  if (!recipeMode) return common;
  const stepHeading = namedSteps
    ? `heading "Βήμα N: <the action in 2-4 words>" (e.g. "Βήμα 1: Ζυμώνουμε"; the app shows "ΒΗΜΑ 1" as a separate badge)`
    : `heading "Βήμα N"`;
  return `${common}
- This is a recipe. The ingredients scene uses "ingredients": heading "Υλικά" (or "Υλικά για τη ζύμη" etc.), items = every ingredient with its exact quantity, one per item, e.g. "500 γρ. αλεύρι", "2 κ.σ. ελαιόλαδο" (max 16 items).
- Each execution step scene uses "step-badge": ${stepHeading}, subheading the key temperature and/or time, e.g. "180°C • 45'". Leave subheading "" if there is none.`;
}

function articleGuidance(recipeMode: boolean): string {
  if (recipeMode) {
    return `seo.blogArticleMarkdown: a complete recipe article in Greek Markdown for a food blog, in this order: "# <recipe name>", an intro with the dish's origin, folklore and the people or feast it belongs to; "## Υλικά" as a bulleted list with exact quantities; "## Εκτέλεση" as numbered steps with temperatures and times; "## Το μυστικό της επιτυχίας"; "## Σερβίρισμα". Quantities must match the video.`;
  }
  return `seo.blogArticleMarkdown: a companion article in Greek Markdown (an "# " title, 3-5 "## " sections) that expands on the video for a blog.`;
}

/** Πώς χρησιμοποιείται μια συνταγή από URL: πιστά, χωρίς επινοήσεις. */
const RECIPE_GUIDANCE = `

Source recipe: the user message contains a recipe imported from a web page. It is the single source of truth for the dish.
- Use exactly its ingredients and quantities, with the units as written (e.g. "500 γρ.", "1 κ.γ."). Do not add, drop or change any. If there are more than 16, merge only minor seasonings into one item (e.g. "αλάτι, πιπέρι, ρίγανη").
- Follow its steps in the same order. Each "step-badge" subheading uses the real temperature and/or time stated in that step (e.g. "180°C • 45'"); never invent one, and use "" when the step gives none.
- Prep and cooking times, servings and region come from the recipe. If the recipe is not in Greek, translate it into natural Greek without changing any quantity.
- In ttsText, say every quantity, temperature and time fully in words (e.g. "πεντακόσια γραμμάρια", "εκατόν ογδόντα βαθμούς").
- seo.blogArticleMarkdown uses the same ingredients and steps, and ends with a line "Πηγή: <source URL>".
- If only the article text is given (no lists), take the ingredients and steps from it; do not make up quantities it does not state.`;

/** Πώς χρησιμοποιούνται οι σημειώσεις του χρήστη. */
const REFERENCE_GUIDANCE = `

Reference notes: the user message contains the user's own notes or source text for this episode. Base the script on them: keep their facts, names, numbers and order of events, and do not contradict them. Add only well-established facts they do not cover. Rewrite in natural spoken Greek in your own words; do not copy long passages.`;

/** Οι γραμμές για τις σκηνές: όπως πάντα, ή με τον στόχο διάρκειας. */
function sceneGuidance(request: EpisodePackRequest): string {
  const { sceneCount, durationTarget } = request;
  if (!durationTarget) {
    return `- Exactly ${sceneCount} scenes, in story order.
- narrationText: the subtitles, at most 15-20 words, one idea per scene.`;
  }
  const budget = getWordBudget(durationTarget, sceneCount);
  const sentences =
    budget.perSceneMax > 25 ? "2-3 short spoken sentences" : "1-2 short sentences";
  return `- Exactly ${sceneCount} scenes, in story order.
- ${formatDurationPrompt(durationTarget, sceneCount)}
- narrationText: the subtitles, about ${budget.perSceneMin}-${budget.perSceneMax} words (${sentences}), one idea per scene.`;
}

/** Οι οδηγίες προς το LLM: ίδιες για το 1-click και για το Master Prompt. */
export function buildEpisodePackPrompt(
  request: EpisodePackRequest,
): { system: string; user: string } {
  const { idea, preset, sceneCount, recipe } = request;
  const hasRecipe = Boolean(recipe);
  const recipeMode = isRecipeEpisode(request);
  const reference = request.referenceText?.trim() ?? "";
  const structure = formatBlueprintPrompt(request.blueprint ?? undefined, sceneCount);
  const visual = formatVisualDictionaryPrompt(getPromptVisualTerms(request));
  const persona = preset.scriptPersona?.trim()
    ? preset.scriptPersona.trim()
    : "Clear, warm narration that keeps the viewer watching until the end.";
  const style = preset.midjourneyStyleSuffix?.trim();

  const system = `You write complete, ready-to-produce episodes for a Greek faceless YouTube channel: "${preset.name}" (${preset.description}). Format: ${preset.aspectRatio}. Each scene is one still image on screen with a slow Ken Burns move, narrated by a text-to-speech voice and shown as subtitles.

Channel voice and structure (follow it closely):
${persona}

Write everything the viewer reads or hears in natural, modern Greek. Write image prompts in English.

${structure ? `${structure}\n\n` : ""}Scenes:
${sceneGuidance(request)} Spoken Greek, not bookish. Numbers and abbreviations as a reader would expect to see them (e.g. "500 γρ.", "180°C").
- ttsText: the same sentence prepared for the ElevenLabs voice: numbers, units and abbreviations written out in words, commas and "…" for natural pauses. For a longer pause you may use <break time="0.6s" /> (at most 1.5s, rarely). No other markup.
- title: a short Greek title for the scene (max 8 words).
- imagePrompt: an English Midjourney prompt for this scene's image: the subject, setting, composition and light, specific enough that consecutive scenes stay visually consistent. Do not add style keywords or parameters such as --ar; the app appends the channel style${style ? ` ("${style}")` : ""}.
- motionType: "zoom-in" for details and emotion, "zoom-out" for reveals, "pan-left"/"pan-right" for landscapes and wide shots. Vary it between neighbouring scenes.
- overlayCard:
${overlayGuidance(preset, recipeMode, request.blueprint === "recipe-steps")}

Accuracy: do not invent facts, names or dates. When a story is a myth or legend, say so.

SEO (Greek):
- seo.youtubeTitles: 5 options, at most 70 characters each, keyword first, curiosity without clickbait.
- seo.description: 2-3 short paragraphs for the YouTube description, ending with 3-5 hashtags.
- seo.tags: 15-25 search tags, Greek and English.
- seo.thumbnailPrompt: an English Midjourney prompt for the thumbnail: one bold, readable subject with empty space for a title.${preset.thumbnailPromptStyle?.trim() ? ` Channel thumbnail style: ${preset.thumbnailPromptStyle.trim()}` : ""}
- ${articleGuidance(recipeMode)}${hasRecipe ? RECIPE_GUIDANCE : ""}${reference ? REFERENCE_GUIDANCE : ""}${visual ? `\n\n${visual}` : ""}`;

  let user = recipe
    ? `Episode idea:\n${idea.trim()}\n\nSource recipe (imported from ${recipe.sourceUrl}):\n${formatRecipePromptText(recipe)}`
    : `Episode idea:\n${idea.trim()}`;
  if (reference) {
    user += `\n\nReference notes from the user:\n<<<\n${reference.slice(0, MAX_REFERENCE_LENGTH)}\n>>>`;
  }
  return { system, user };
}

/** Το JSON Schema της απάντησης, για το strict mode του OpenAI και για το Master Prompt. */
export function getEpisodePackJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(episodePackLlmSchema) as Record<
    string,
    unknown
  >;
  delete schema.$schema;
  return schema;
}

/** Ένα κείμενο για επικόλληση στο claude.ai: οδηγίες, ιδέα και αυστηρό JSON Schema. */
export function buildMasterPrompt(request: EpisodePackRequest): string {
  const { system, user } = buildEpisodePackPrompt(request);
  return `${system}

${user}

Reply with ONE JSON object only, no text before or after it and no code fence. It must match this JSON Schema exactly:
${JSON.stringify(getEpisodePackJsonSchema(), null, 2)}`;
}
