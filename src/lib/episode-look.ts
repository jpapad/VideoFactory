// Η εμφάνιση του επεισοδίου (υπότιτλοι, εφέ, μπάρα προόδου, υδατογράφημα, ήχοι μετάβασης):
// τι ισχύει όταν το επεισόδιο δεν ορίζει κάτι. Χωρίς Remotion: το χρησιμοποιούν server, UI και σύνθεση.
import { getBuiltInPreset } from "../presets";
import { outroShowsLogo } from "./card-theme";
import type {
  ChannelPreset,
  Episode,
  LogoPosition,
  SubtitleStyleId,
  TransitionSfx,
  TransitionSfxType,
  VisualEffectId,
} from "../types/episode";
import type { TimelineEntry } from "./timing";

export const SUBTITLE_STYLE_IDS = [
  "cinematic-box",
  "pop-karaoke",
  "storybook-pill",
  "minimal-editorial",
  "paper-note-top",
] as const satisfies readonly SubtitleStyleId[];

export const SUBTITLE_STYLE_INFO: Record<
  SubtitleStyleId,
  { name: string; description: string }
> = {
  "cinematic-box": {
    name: "Cinematic Box",
    description: "Σκούρο ημιδιαφανές πλαίσιο με λεπτό χρυσό περίγραμμα",
  },
  "pop-karaoke": {
    name: "Pop Karaoke",
    description: "2–4 λέξεις τη φορά, τονίζεται η λέξη που ακούγεται",
  },
  "storybook-pill": {
    name: "Storybook",
    description: "Στρογγυλεμένη ζεστή κάρτα με μεγάλα γράμματα",
  },
  "minimal-editorial": {
    name: "Minimal Editorial",
    description: "Λευκό κείμενο με διακριτική σκιά, χωρίς πλαίσιο",
  },
  "paper-note-top": {
    name: "Χάρτινη σημείωση",
    description: "Κομμένο φύλλο τετραδίου στην κορυφή, serif μελάνι (Shorts/Reels)",
  },
};

export const VISUAL_EFFECT_IDS = [
  "none",
  "gold-dust",
  "film-grain",
  "storybook-sparkles",
  "steam-wisps",
  "warm-embers",
  "sunbeams",
  "vignette-cinema",
] as const satisfies readonly VisualEffectId[];

export const VISUAL_EFFECT_LABELS: Record<VisualEffectId, string> = {
  none: "Χωρίς εφέ",
  "gold-dust": "Χρυσή σκόνη",
  "film-grain": "Κόκκος φιλμ",
  "storybook-sparkles": "Αστεράκια παραμυθιού",
  "steam-wisps": "Ατμός (ζεστά φαγητά)",
  "warm-embers": "Ζεστές σπίθες (ψητά, επική ιστορία)",
  sunbeams: "Ηλιαχτίδες & bokeh (καλοκαίρι, νησιά)",
  "vignette-cinema": "Κινηματογραφική βινιέτα",
};

export const TRANSITION_SFX_TYPES = [
  "none",
  "whoosh",
  "page-turn",
  "cinematic-hit",
] as const satisfies readonly TransitionSfxType[];

export type SfxSound = Exclude<TransitionSfxType, "none">;

export const TRANSITION_SFX_LABELS: Record<TransitionSfxType, string> = {
  none: "Χωρίς ήχο",
  whoosh: "Whoosh (Explainers, Shorts)",
  "page-turn": "Γύρισμα σελίδας (Παραμύθια)",
  "cinematic-hit": "Cinematic hit (Ιστορία, Γαστρονομία)",
};

/**
 * Τα built-in εφέ ήχου (public/sfx/). Το peakSeconds είναι η στιγμή που ο ήχος κορυφώνεται:
 * αυτή πέφτει στη μέση του crossfade, εκεί που το μάτι βλέπει την αλλαγή.
 */
export const SFX_SPECS: Record<
  SfxSound,
  { seconds: number; peakSeconds: number }
> = {
  whoosh: { seconds: 0.75, peakSeconds: 0.36 },
  "page-turn": { seconds: 0.6, peakSeconds: 0.22 },
  "cinematic-hit": { seconds: 2.2, peakSeconds: 0.01 },
};

export const SFX_SOUNDS = Object.keys(SFX_SPECS) as SfxSound[];

export function isSfxSound(value: string): value is SfxSound {
  return Object.hasOwn(SFX_SPECS, value);
}

export const sfxPath = (sound: SfxSound) => `/sfx/${sound}.wav`;

export const DEFAULT_SFX_VOLUME = 0.15;
/** Το UI δεν ανεβαίνει πιο πάνω: ένα εφέ μετάβασης δεν πρέπει να σκεπάζει τη φωνή. */
export const MAX_SFX_UI_VOLUME = 0.5;
export const MAX_WATERMARK_LENGTH = 40;

/** Ένα πεδίο του preset ή, για custom preset χωρίς αυτό, του έτοιμου καναλιού από το οποίο προήλθε. */
function inherited<K extends keyof ChannelPreset>(
  preset: ChannelPreset,
  key: K,
): ChannelPreset[K] | undefined {
  return (
    preset[key] ??
    (preset.basedOn ? getBuiltInPreset(preset.basedOn)?.[key] : undefined)
  );
}

export function getDefaultSubtitleStyle(
  preset: ChannelPreset,
): SubtitleStyleId {
  return (
    inherited(preset, "defaultSubtitleStyle") ??
    (preset.aspectRatio === "9:16" ? "pop-karaoke" : "cinematic-box")
  );
}

/** Το όνομα του στυλ υποτίτλων του καναλιού, για το UI (π.χ. «Χάρτινη σημείωση»). */
export function getSubtitleStyleName(preset: ChannelPreset): string {
  return SUBTITLE_STYLE_INFO[getDefaultSubtitleStyle(preset)].name;
}

export function getDefaultVisualEffect(preset: ChannelPreset): VisualEffectId {
  return inherited(preset, "defaultVisualEffect") ?? "none";
}

export function getDefaultSfxSound(preset: ChannelPreset): SfxSound {
  const sound = inherited(preset, "defaultTransitionSfx");
  if (sound && sound !== "none") return sound;
  return preset.aspectRatio === "9:16" ? "whoosh" : "cinematic-hit";
}

/** Ήχοι μετάβασης: κλειστοί μέχρι να τους ανοίξει ο χρήστης, με τον ήχο του καναλιού έτοιμο. */
export function getDefaultTransitionSfx(preset: ChannelPreset): TransitionSfx {
  return {
    enabled: false,
    type: getDefaultSfxSound(preset),
    volume: DEFAULT_SFX_VOLUME,
  };
}

export function getChannelName(preset: ChannelPreset): string {
  return preset.channelName?.trim() || preset.name;
}

// --- Λογότυπο καναλιού (Milestone 6)

export const LOGO_POSITIONS = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
] as const satisfies readonly LogoPosition[];

export const LOGO_POSITION_LABELS: Record<LogoPosition, string> = {
  "top-left": "Πάνω αριστερά",
  "top-right": "Πάνω δεξιά",
  "bottom-left": "Κάτω αριστερά",
  "bottom-right": "Κάτω δεξιά",
};

export const DEFAULT_LOGO_POSITION: LogoPosition = "top-left";
export const DEFAULT_LOGO_OPACITY = 0.85;
export const MIN_LOGO_OPACITY = 0.2;

/** Το /assets/logo-<16 hex>.(png|webp|svg) που γράφει το upload λογοτύπου. */
export const LOGO_URL_PATTERN =
  /^\/assets\/logo-[a-f0-9]{16}\.(?:png|webp|svg)(?:\?v=\d+)?$/;

export interface ChannelLogo {
  url: string;
  position: LogoPosition;
  opacity: number;
}

/** Το λογότυπο του καναλιού με τα defaults, ή null αν δεν έχει. */
export function getChannelLogo(preset: ChannelPreset): ChannelLogo | null {
  const url = preset.logoUrl?.trim();
  if (!url) return null;
  const opacity = preset.logoOpacity ?? DEFAULT_LOGO_OPACITY;
  return {
    url,
    position: preset.logoPosition ?? DEFAULT_LOGO_POSITION,
    opacity: Math.min(1, Math.max(MIN_LOGO_OPACITY, opacity)),
  };
}

/**
 * Τα διαστήματα (σε frames) όπου το λογότυπο της γωνίας κρύβεται, γιατί το δείχνει ήδη μεγάλο η
 * κάρτα εισαγωγής ή (με το preset) η κάρτα κλεισίματος που έχει λογότυπο.
 */
export function getLogoHiddenRanges(
  timeline: readonly TimelineEntry[],
  preset?: ChannelPreset,
): { from: number; to: number }[] {
  const outroLogo = preset ? outroShowsLogo(preset) : false;
  return timeline
    .filter(
      (entry) =>
        entry.scene.overlayCard?.type === "intro-bumper" ||
        (outroLogo && entry.scene.overlayCard?.type === "end-screen-cta"),
    )
    .map((entry) => ({
      from: entry.from,
      to: entry.from + entry.durationInFrames,
    }));
}

/** Πόσο ορατό είναι το λογότυπο της γωνίας (0..1): σβήνει ομαλά γύρω από την κάρτα εισαγωγής. */
export function getLogoVisibility(
  frame: number,
  hidden: readonly { from: number; to: number }[],
  fadeFrames = 10,
): number {
  let visibility = 1;
  for (const { from, to } of hidden) {
    if (frame >= from && frame < to) return 0;
    if (frame < from) visibility = Math.min(visibility, (from - frame) / fadeFrames);
    else visibility = Math.min(visibility, (frame - to + 1) / fadeFrames);
  }
  return Math.min(1, Math.max(0, visibility));
}

export interface EpisodeLook {
  subtitleStyle: SubtitleStyleId;
  visualEffect: VisualEffectId;
  showProgressBar: boolean;
  /** "" = χωρίς υδατογράφημα. */
  watermarkText: string;
  /** null όταν δεν ακούγεται τίποτα (κλειστό, "none" ή ένταση 0). */
  sfx: { sound: SfxSound; volume: number } | null;
}

export function resolveEpisodeLook(
  episode: Episode,
  preset: ChannelPreset,
): EpisodeLook {
  const sfx = episode.transitionSfx ?? getDefaultTransitionSfx(preset);
  const volume = Math.min(1, Math.max(0, sfx.volume));
  return {
    subtitleStyle:
      episode.subtitleStyleOverride ?? getDefaultSubtitleStyle(preset),
    visualEffect: episode.visualEffect ?? getDefaultVisualEffect(preset),
    showProgressBar: episode.showProgressBar ?? preset.aspectRatio === "9:16",
    watermarkText: (episode.watermarkText ?? "")
      .replace(/\s+/gu, " ")
      .trim()
      .slice(0, MAX_WATERMARK_LENGTH),
    sfx:
      sfx.enabled && sfx.type !== "none" && volume > 0
        ? { sound: sfx.type, volume }
        : null,
  };
}

export interface SfxCue {
  sceneId: string;
  /** Πρώτο frame του ήχου μέσα στο επεισόδιο. */
  from: number;
  durationInFrames: number;
}

/**
 * Ένας ήχος σε κάθε αλλαγή σκηνής (όχι στην αρχή του βίντεο), ώστε η κορύφωσή του να πέφτει
 * στη μέση του crossfade. Δεν αγγίζει τη μουσική: το ducking κοιτά μόνο την αφήγηση.
 */
export function getTransitionSfxCues(
  timeline: readonly TimelineEntry[],
  fps: number,
  sound: SfxSound,
): SfxCue[] {
  const { seconds, peakSeconds } = SFX_SPECS[sound];
  const durationInFrames = Math.ceil(seconds * fps);
  const lead = Math.round(peakSeconds * fps);
  return timeline.slice(1).map((entry) => ({
    sceneId: entry.scene.id,
    from: Math.max(
      0,
      entry.from + Math.floor(entry.transitionInFrames / 2) - lead,
    ),
    durationInFrames,
  }));
}
