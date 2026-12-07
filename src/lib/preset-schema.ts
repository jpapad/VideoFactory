import { z } from "zod";
import type {
  AspectRatio,
  ChannelPreset,
  MotionType,
  PlaceholderMotif,
  ThemeFont,
} from "../types/episode";
import { CARD_THEME_IDS, MAX_OUTRO_SUBTITLE, MAX_OUTRO_TITLE } from "./card-theme";
import {
  LOGO_POSITIONS,
  LOGO_URL_PATTERN,
  MIN_LOGO_OPACITY,
  SUBTITLE_STYLE_IDS,
  TRANSITION_SFX_TYPES,
  VISUAL_EFFECT_IDS,
} from "./episode-look";

export const THEME_FONT_VALUES = [
  "Playfair Display",
  "Noto Serif Display",
  "Noto Sans",
  "Manrope",
  "Noto Serif",
] as const satisfies readonly ThemeFont[];
export const MOTION_VALUES = [
  "zoom-in",
  "zoom-out",
  "pan-left",
  "pan-right",
] as const satisfies readonly MotionType[];
export const MOTIF_VALUES = [
  "meander",
  "storybook",
  "grid",
  "kitchen",
] as const satisfies readonly PlaceholderMotif[];

export const MAX_CUSTOM_PRESETS = 100;
const FPS = 30;

/** Οι διαστάσεις βγαίνουν πάντα από τις αναλογίες, ώστε να μη χαλάσουν υπότιτλοι και διάταξη. */
export const DIMENSIONS: Record<
  AspectRatio,
  { width: number; height: number }
> = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
};

export const CUSTOM_PRESET_PREFIX = "custom-";

export function isCustomPresetId(id: string): boolean {
  return id.startsWith(CUSTOM_PRESET_PREFIX);
}

const hexColor = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Το χρώμα πρέπει να είναι σε μορφή #RRGGBB");

const optionalText = (max: number) => z.string().trim().max(max).default("");

/** Ό,τι μπορεί να αλλάξει ο χρήστης σε ένα custom preset. */
export const presetInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Το όνομα δεν μπορεί να είναι κενό")
    .max(80, "Το όνομα έως 80 χαρακτήρες"),
  description: optionalText(200),
  aspectRatio: z.enum(["16:9", "9:16"]),
  theme: z.object({
    primaryColor: hexColor,
    accentColor: hexColor,
    backgroundColor: hexColor,
    fontFamily: z.enum(THEME_FONT_VALUES),
    titleFontFamily: z.enum(THEME_FONT_VALUES).optional(),
  }),
  defaultMotion: z.enum(MOTION_VALUES),
  placeholderMotif: z.enum(MOTIF_VALUES),
  midjourneyStyleSuffix: optionalText(500),
  // Κενό = χρήση του ELEVENLABS_VOICE_ID. Τα ids του ElevenLabs είναι αλφαριθμητικά.
  defaultVoiceId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{0,64}$/, "Το voice ID έχει μόνο γράμματα και αριθμούς")
    .optional()
    .transform((value) => value || undefined),
  scriptPersona: optionalText(2000),
  musicMoodTag: optionalText(60),
  basedOn: z.string().max(64).optional(),
  // Milestone 4. Προαιρετικά, ώστε τα custom presets που αποθηκεύτηκαν πριν να διαβάζονται κανονικά.
  // Κενό = το όνομα του preset (βλ. getChannelName).
  channelName: z
    .string()
    .trim()
    .max(60, "Το όνομα καναλιού έως 60 χαρακτήρες")
    .optional(),
  defaultSubtitleStyle: z.enum(SUBTITLE_STYLE_IDS).optional(),
  defaultVisualEffect: z.enum(VISUAL_EFFECT_IDS).optional(),
  defaultTransitionSfx: z.enum(TRANSITION_SFX_TYPES).optional(),
  // Milestone 6: λογότυπο. Μόνο αρχεία που έγραψε το upload λογοτύπου (/assets/logo-…).
  logoUrl: z
    .string()
    .regex(LOGO_URL_PATTERN, "Το λογότυπο πρέπει να ανέβει από τη φόρμα του καναλιού")
    .optional(),
  logoPosition: z.enum(LOGO_POSITIONS).optional(),
  logoOpacity: z.number().min(MIN_LOGO_OPACITY).max(1).optional(),
  // Μύθοι & Αλήθειες: ύφος thumbnail prompt και προτεινόμενος αριθμός σκηνών. Προαιρετικά, χωρίς
  // default, ώστε τα παλιά presets να μένουν ακριβώς όπως είναι.
  thumbnailPromptStyle: z.string().trim().max(500).optional(),
  defaultSceneCount: z.number().int().min(3).max(30).optional(),
  // Στυλ καρτών και Outro. Προαιρετικά, χωρίς default: τα παλιά presets μένουν όπως είναι.
  cardTheme: z.enum(CARD_THEME_IDS).optional(),
  outroConfig: z
    .object({
      enabledByDefault: z.boolean().optional(),
      title: z.string().trim().max(MAX_OUTRO_TITLE, `Ο τίτλος του Outro έως ${MAX_OUTRO_TITLE} χαρακτήρες`).optional(),
      subtitle: z.string().trim().max(MAX_OUTRO_SUBTITLE, `Ο υπότιτλος του Outro έως ${MAX_OUTRO_SUBTITLE} χαρακτήρες`).optional(),
      showLogo: z.boolean().optional(),
    })
    .optional(),
  // Intro / Outro βίντεο (public/assets/brand/). Προαιρετικό: τα παλιά presets μένουν χωρίς clips.
  brandClips: z
    .object({ intro: z.boolean().optional(), outro: z.boolean().optional() })
    .optional(),
});

export type PresetInput = z.infer<typeof presetInputSchema>;

/** Ένα πλήρες preset (έτοιμο ή custom), όπως αποθηκεύεται και όπως φτάνει στο Remotion. */
export const channelPresetSchema = presetInputSchema
  .extend({
    id: z.string().regex(/^[a-z0-9-]{1,64}$/),
    width: z.number().int(),
    height: z.number().int(),
    fps: z.literal(FPS),
  })
  .refine(
    (preset) =>
      preset.width === DIMENSIONS[preset.aspectRatio].width &&
      preset.height === DIMENSIONS[preset.aspectRatio].height,
    "Οι διαστάσεις δεν ταιριάζουν με τις αναλογίες",
  ) satisfies z.ZodType<ChannelPreset, unknown>;

/** Ένα custom preset όπως αποθηκεύεται στο data/presets.json. */
export type StoredPreset = z.infer<typeof channelPresetSchema>;

export function buildCustomPreset(
  id: string,
  input: PresetInput,
): StoredPreset {
  return {
    id,
    ...input,
    ...DIMENSIONS[input.aspectRatio],
    fps: FPS,
  };
}

export { contrastRatio } from "./color";
