import { z } from "zod";
import { brandClipsConfigSchema } from "./brand-clips";
import type {
  BackgroundMusic,
  Episode,
  EpisodeSeo,
  Scene,
  SceneEffects,
  SceneOverlayCard,
  TransitionSfx,
} from "../types/episode";
import {
  MAX_WATERMARK_LENGTH,
  SUBTITLE_STYLE_IDS,
  TRANSITION_SFX_TYPES,
  VISUAL_EFFECT_IDS,
} from "./episode-look";
import {
  MAX_OVERLAY_ITEMS,
  MAX_OVERLAY_TEXT,
  OVERLAY_CARD_TYPES,
} from "./overlay";
import { MAX_SCENE_SECONDS } from "./timing";
import { CARD_THEME_IDS } from "./card-theme";
import {
  ATMOSPHERE_OVERLAY_IDS,
  CAMERA_MOTION_IDS,
  COLOR_FILTER_IDS,
  normalizeEffects,
  SCENE_TRANSITION_IDS,
} from "./scene-effects";
import { seriesIdSchema } from "./series";
import { VOICE_ID_PATTERN } from "./voices";

const voiceIdField = z.string().regex(VOICE_ID_PATTERN, "Μη έγκυρο voice ID");

export const MAX_TEXT_LENGTH = 5000;
export const MAX_IMAGE_PROMPT_LENGTH = 2000;

/** Τα ids γίνονται ονόματα αρχείων, οπότε δεν επιτρέπονται τελείες, slashes ή κενά. */
export const idSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/, "Μη έγκυρο αναγνωριστικό");

/** Έτοιμα ("history-16-9") και custom ("custom-...") presets. Αν υπάρχει, το ελέγχει ο server. */
export const presetIdSchema = z
  .string()
  .regex(/^[a-z0-9-]{1,64}$/, "Μη έγκυρο preset");

const mediaUrl = (folder: string) =>
  z
    .string()
    .regex(
      new RegExp(`^/${folder}/[A-Za-z0-9_-]+\\.[a-z0-9]+(\\?v=\\d+)?$`),
      `Επιτρέπονται μόνο αρχεία από το /${folder}/`,
    );

const overlayText = z.string().max(MAX_OVERLAY_TEXT).optional();

export const overlayCardSchema = z.object({
  type: z.enum(OVERLAY_CARD_TYPES),
  heading: overlayText,
  subheading: overlayText,
  items: z
    .array(z.string().max(MAX_OVERLAY_TEXT))
    .max(MAX_OVERLAY_ITEMS)
    .optional(),
}) satisfies z.ZodType<SceneOverlayCard>;

/**
 * Εφέ επεισοδίου ή σκηνής. Μια άγνωστη τιμή (π.χ. από νεότερη έκδοση) απλώς αγνοείται και ο
 * άξονας κληρονομείται: ένα επεισόδιο ή ένας Φάκελος Έργου δεν απορρίπτεται ποτέ για ένα εφέ.
 */
export const sceneEffectsSchema = z
  .object({
    motion: z.enum(CAMERA_MOTION_IDS).optional().catch(undefined),
    filter: z.enum(COLOR_FILTER_IDS).optional().catch(undefined),
    overlay: z.enum(ATMOSPHERE_OVERLAY_IDS).optional().catch(undefined),
    transition: z.enum(SCENE_TRANSITION_IDS).optional().catch(undefined),
  })
  .optional()
  .catch(undefined)
  .transform((effects) => normalizeEffects(effects)) satisfies z.ZodType<SceneEffects | undefined>;

export const sceneSchema = z.object({
  id: idSchema,
  order: z.number().int().nonnegative(),
  title: z.string().max(200).optional(),
  narrationText: z.string().max(MAX_TEXT_LENGTH),
  ttsText: z.string().max(MAX_TEXT_LENGTH),
  imageUrl: z.union([z.literal(""), mediaUrl("assets")]),
  imagePrompt: z.string().max(MAX_IMAGE_PROMPT_LENGTH).optional(),
  overlayCard: overlayCardSchema.optional(),
  motionType: z.enum(["zoom-in", "zoom-out", "pan-left", "pan-right"]),
  audioUrl: mediaUrl("audio").optional(),
  audioMeta: z
    .object({
      durationInSeconds: z.number().positive(),
      sourceText: z.string(),
      provider: z.enum(["elevenlabs", "placeholder"]),
      voiceId: z.union([z.literal(""), voiceIdField]).optional(),
    })
    .optional(),
  durationInSeconds: z.number().positive().max(MAX_SCENE_SECONDS),
  isDurationManual: z.boolean().optional(),
  voiceId: voiceIdField.optional(),
  effects: sceneEffectsSchema,
}) satisfies z.ZodType<Scene>;

const volumeSchema = z.number().min(0).max(1);

export const backgroundMusicSchema = z.object({
  url: mediaUrl("music"),
  name: z.string().max(200),
  volume: volumeSchema,
  duckingVolume: volumeSchema,
  loop: z.boolean(),
  durationInSeconds: z.number().positive().optional(),
  attribution: z.string().max(1000).optional(),
  sourceUrl: z
    .string()
    .max(500)
    .regex(/^https:\/\//, "Μόνο https σύνδεσμοι")
    .optional(),
}) satisfies z.ZodType<BackgroundMusic>;

/** Όρια του YouTube: τίτλος 100, περιγραφή 5000 χαρακτήρες. */
export const episodeSeoSchema = z.object({
  youtubeTitles: z.array(z.string().max(100)).max(10),
  description: z.string().max(5000),
  tags: z.array(z.string().max(100)).max(40),
  thumbnailPrompt: z.string().max(MAX_IMAGE_PROMPT_LENGTH),
  blogArticleMarkdown: z.string().max(30_000).optional(),
}) satisfies z.ZodType<EpisodeSeo>;

export const subtitleStyleSchema = z.enum(SUBTITLE_STYLE_IDS);
export const visualEffectSchema = z.enum(VISUAL_EFFECT_IDS);
export const transitionSfxTypeSchema = z.enum(TRANSITION_SFX_TYPES);

export const transitionSfxSchema = z.object({
  enabled: z.boolean(),
  type: transitionSfxTypeSchema,
  volume: volumeSchema,
}) satisfies z.ZodType<TransitionSfx>;

export const episodeSchema = z.object({
  id: idSchema,
  title: z.string().max(300),
  presetId: presetIdSchema,
  scenes: z.array(sceneSchema).max(500),
  backgroundMusic: backgroundMusicSchema.optional(),
  seo: episodeSeoSchema.optional(),
  subtitleStyleOverride: subtitleStyleSchema.optional(),
  cardThemeOverride: z.enum(CARD_THEME_IDS).optional(),
  voiceId: voiceIdField.optional(),
  seriesId: seriesIdSchema.optional(),
  visualEffect: visualEffectSchema.optional(),
  effects: sceneEffectsSchema,
  // Λείπει ή άγνωστη τιμή (παλιό ή νεότερο project.json): ό,τι ορίζει το κανάλι.
  brandClips: brandClipsConfigSchema,
  showProgressBar: z.boolean().optional(),
  watermarkText: z.string().max(MAX_WATERMARK_LENGTH).optional(),
  transitionSfx: transitionSfxSchema.optional(),
  status: z.enum(["draft", "audio-ready", "exported"]).optional(),
  updatedAt: z.string().max(40).optional(),
  exportedVideoUrl: mediaUrl("exports").optional(),
  thumbnailUrl: mediaUrl("assets").optional(),
  exportFingerprint: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
}) satisfies z.ZodType<Episode>;
