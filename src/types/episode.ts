export type AspectRatio = "16:9" | "9:16";

export type MotionType = "zoom-in" | "zoom-out" | "pan-left" | "pan-right";

// --- Εφέ εικόνας (lib/scene-effects.ts): ρύθμιση επεισοδίου και προαιρετικό override ανά σκηνή.

/** Κίνηση κάμερας. Οι τέσσερις πρώτες είναι οι κλασικές Ken Burns του scene.motionType. */
export type CameraMotionId =
  | "none"
  | MotionType
  | "pulse-zoom"
  | "impact-shake";

/** Χρωματικό φίλτρο της εικόνας. */
export type ColorFilterId =
  | "none"
  | "warm-epic"
  | "dark-moody"
  | "vintage-sepia"
  | "vibrant-contrast";

/** Ατμοσφαιρικό overlay που μπορεί να αλλάζει ανά σκηνή (πέρα από το visualEffect του επεισοδίου). */
export type AtmosphereOverlayId =
  | "none"
  | "embers"
  | "dust-light"
  | "rain-mist"
  | "film-grain-vignette";

/** Η μετάβαση προς μια σκηνή από την προηγούμενη. "none" = απότομο cut. */
export type SceneTransitionId =
  | "none"
  | "crossfade"
  | "flash-white"
  | "dip-black"
  | "slide-left";

/**
 * Εφέ μιας σκηνής ή ενός επεισοδίου. Κάθε άξονας που λείπει κληρονομείται: σκηνή -> επεισόδιο ->
 * η εμφάνιση που είχαν πάντα τα επεισόδια (κίνηση του scene.motionType, χωρίς φίλτρο και overlay,
 * crossfade).
 */
export interface SceneEffects {
  motion?: CameraMotionId;
  filter?: ColorFilterId;
  overlay?: AtmosphereOverlayId;
  transition?: SceneTransitionId;
}

/** Τα έτοιμα κανάλια. Τα custom presets έχουν ids της μορφής "custom-...". */
export type BuiltInPresetId =
  | "history-16-9"
  | "kids-16-9"
  | "explainer-shorts-9-16"
  | "gastronomy-16-9"
  | "myths-and-truths-9-16";

export type PresetId = BuiltInPresetId | (string & {});

/** Λογικό όνομα γραμματοσειράς. Το πραγματικό CSS stack ορίζεται στο remotion/fonts.ts. */
export type ThemeFont =
  | "Playfair Display"
  | "Noto Serif Display"
  | "Noto Sans"
  | "Manrope"
  | "Noto Serif";

/** Διακοσμητικό θέμα για σκηνές που δεν έχουν ακόμη εικόνα. */
export type PlaceholderMotif = "meander" | "storybook" | "grid" | "kitchen";

/** Πώς εμφανίζονται οι υπότιτλοι. */
export type SubtitleStyleId =
  | "cinematic-box"
  | "pop-karaoke"
  | "storybook-pill"
  | "minimal-editorial"
  // Κάρτα χαρτιού τετραδίου στην κορυφή του κάδρου (Shorts/Reels).
  | "paper-note-top";

/** Ατμοσφαιρικό εφέ πάνω από την εικόνα, ίδιο σε όλο το επεισόδιο. */
export type VisualEffectId =
  | "none"
  | "gold-dust"
  | "film-grain"
  | "storybook-sparkles"
  // Milestone 6
  | "steam-wisps"
  | "warm-embers"
  | "sunbeams"
  | "vignette-cinema";

/** Πώς φαίνονται οι κάρτες (intro, βήματα, υλικά, fact callout, outro). Default "dark-glass". */
export type CardThemeId =
  | "dark-glass"
  | "paper-parchment"
  | "high-contrast-alert"
  | "clean-light";

/** Στόχος διάρκειας της Δημιουργίας από Ιδέα (σκηνές και λέξεις: lib/story-plan.ts). */
export type DurationTargetId =
  | "short-45s"
  | "extended-90s"
  | "minidoc-4m"
  | "full-8m";

/** Δομή αφήγησης (Blueprint) της Δημιουργίας από Ιδέα. «auto»: όπως ορίζει το κανάλι. */
export type StoryBlueprint =
  | "auto"
  | "fairytale"
  | "myth-vs-truth"
  | "fact-explainer"
  | "recipe-steps";

/** Η κάρτα κλεισίματος (end-screen-cta) του καναλιού. */
export interface OutroConfig {
  /** Η Δημιουργία από Ιδέα βάζει πάντα κάρτα κλεισίματος στην τελευταία σκηνή. */
  enabledByDefault?: boolean;
  /** Π.χ. «Ευχαριστούμε που παρακολουθήσατε»· μπαίνει όταν η κάρτα της σκηνής δεν έχει τίτλο. */
  title?: string;
  /** Π.χ. «Κάντε εγγραφή για το επόμενο επεισόδιο». */
  subtitle?: string;
  /** Το λογότυπο του καναλιού στην κάρτα (default ναι, αν υπάρχει λογότυπο). */
  showLogo?: boolean;
}

/**
 * Intro / Outro βίντεο από σταθερά αρχεία του project (public/assets/brand/intro.mp4, outro.mp4).
 * Ξεχωριστά από την κάρτα κλεισίματος (outroConfig): αυτά είναι έτοιμα clips πριν και μετά τις
 * σκηνές. Κάθε πεδίο που λείπει κληρονομείται: επεισόδιο -> κανάλι -> όχι.
 */
export interface BrandClipsConfig {
  intro?: boolean;
  outro?: boolean;
}

/** Η γωνία του λογοτύπου. Default πάνω αριστερά: πάνω δεξιά τα 9:16 έχουν τα κουμπιά των πλατφορμών. */
export type LogoPosition =
  "top-left" | "top-right" | "bottom-left" | "bottom-right";

export type TransitionSfxType =
  "none" | "whoosh" | "page-turn" | "cinematic-hit";

/** Ηχητικό εφέ στις αλλαγές σκηνής. */
export interface TransitionSfx {
  enabled: boolean;
  type: TransitionSfxType;
  /** 0 έως 1. Χαμηλά (default 0.15), ώστε να μην καλύπτει ποτέ την αφήγηση. */
  volume: number;
}

export interface ChannelTheme {
  /** Κύριο κείμενο (υπότιτλοι, τίτλοι). Πρέπει να διαβάζεται πάνω στο backgroundColor. */
  primaryColor: string;
  accentColor: string;
  backgroundColor: string;
  /** Γραμματοσειρά υποτίτλων και κειμένου. */
  fontFamily: ThemeFont;
  /** Γραμματοσειρά τίτλων και overlays. Αν λείπει, χρησιμοποιείται η fontFamily. */
  titleFontFamily?: ThemeFont;
}

export interface ChannelPreset {
  id: PresetId;
  name: string;
  description: string;
  aspectRatio: AspectRatio;
  width: number;
  height: number;
  fps: number;
  theme: ChannelTheme;
  defaultMotion: MotionType;
  placeholderMotif: PlaceholderMotif;
  /** Μπαίνει στο τέλος κάθε Midjourney prompt, για ενιαίο ύφος εικόνων. */
  midjourneyStyleSuffix?: string;
  /**
   * Προεπιλεγμένη φωνή ElevenLabs του καναλιού· αλλιώς ELEVENLABS_VOICE_ID. Ένα επεισόδιο ή
   * μια σκηνή μπορούν να ορίσουν άλλη (lib/voices.ts: resolveVoice).
   */
  defaultVoiceId?: string;
  /** Οδηγίες ύφους και δομής για τη δημιουργία σεναρίου από ιδέα. */
  scriptPersona?: string;
  /** Πώς πρέπει να είναι το thumbnail prompt του SEO pack (στα αγγλικά). */
  thumbnailPromptStyle?: string;
  /** Πόσες σκηνές προτείνει η Δημιουργία από Ιδέα για αυτό το κανάλι (3–30). */
  defaultSceneCount?: number;
  /** Στυλ καρτών & βημάτων. Χωρίς αυτό: "dark-glass", η εμφάνιση που είχαν πάντα. */
  cardTheme?: CardThemeId;
  /** Η κάρτα κλεισίματος (Outro) του καναλιού. */
  outroConfig?: OutroConfig;
  /** Λέξεις για αναζήτηση μουσικής που ταιριάζει στο κανάλι. */
  musicMoodTag?: string;
  /** Μόνο στα custom presets: από ποιο preset προέκυψαν. */
  basedOn?: PresetId;
  /** Το όνομα του καναλιού στην κάρτα κλεισίματος. Αν λείπει, το name. */
  channelName?: string;
  /** Στυλ υποτίτλων, αν το επεισόδιο δεν ορίζει άλλο. */
  defaultSubtitleStyle?: SubtitleStyleId;
  /** Ατμοσφαιρικό εφέ, αν το επεισόδιο δεν ορίζει άλλο. */
  defaultVisualEffect?: VisualEffectId;
  /** Ο ήχος μετάβασης που ταιριάζει στο κανάλι, όταν ενεργοποιηθούν τα SFX. */
  defaultTransitionSfx?: TransitionSfxType;
  // Milestone 6: ταυτότητα καναλιού.
  /** Λογότυπο (PNG/WebP/SVG στο /assets/logo-…). Χωρίς αυτό δεν εμφανίζεται λογότυπο. */
  logoUrl?: string;
  /** Default "top-left". */
  logoPosition?: LogoPosition;
  /** 0.2 έως 1, default 0.85. */
  logoOpacity?: number;
  /** Προεπιλογή Intro/Outro βίντεο για τα επεισόδια του καναλιού. Λείπει: χωρίς clips. */
  brandClips?: BrandClipsConfig;
}

export type TtsProvider = "elevenlabs" | "placeholder";

/** Τι ακριβώς ηχογραφήθηκε, ώστε να ξέρουμε πότε ο ήχος δεν ταιριάζει πια με το κείμενο. */
export interface SceneAudioMeta {
  durationInSeconds: number;
  sourceText: string;
  provider: TtsProvider;
  /**
   * Η φωνή που ζητήθηκε: voice ID, ή "" για το ELEVENLABS_VOICE_ID. Λείπει σε ήχο που φτιάχτηκε
   * πριν υπάρξει η επιλογή φωνής.
   */
  voiceId?: string;
}

export type OverlayCardType =
  | "none"
  | "title-card"
  | "lower-third"
  | "ingredients"
  | "step-badge"
  | "fact-callout"
  | "end-screen-cta"
  | "intro-bumper";

/**
 * Κάρτα πληροφοριών πάνω από την εικόνα της σκηνής (τίτλος, υλικά, βήμα συνταγής...).
 * - fact-callout: heading = το στοιχείο, η φράση ή το μυστικό· subheading = το badge.
 * - end-screen-cta: heading = η προτροπή· subheading = το επόμενο βίντεο. Το όνομα του
 *   καναλιού έρχεται από το preset.
 * - intro-bumper: κάρτα εισαγωγής (σκηνή 1) με λογότυπο και όνομα καναλιού από το preset,
 *   heading = ο τίτλος, subheading = ο υπότιτλος.
 */
export interface SceneOverlayCard {
  type: OverlayCardType;
  heading?: string;
  subheading?: string;
  /** Μόνο για "ingredients": μία γραμμή ανά υλικό. */
  items?: string[];
}

export interface Scene {
  id: string;
  order: number;
  title?: string;
  /** Κείμενο υποτίτλων. */
  narrationText: string;
  /** Κείμενο εκφώνησης για το TTS. Αν είναι κενό, χρησιμοποιείται το narrationText. */
  ttsText: string;
  /** Κενό string = δεν έχει οριστεί εικόνα ακόμη. */
  imageUrl: string;
  /** Midjourney prompt για την εικόνα της σκηνής. */
  imagePrompt?: string;
  overlayCard?: SceneOverlayCard;
  motionType: MotionType;
  audioUrl?: string;
  audioMeta?: SceneAudioMeta;
  durationInSeconds: number;
  /** true όταν ο χρήστης όρισε διάρκεια με το χέρι· τότε το νέο audio δεν την αλλάζει. */
  isDurationManual?: boolean;
  /** Άλλη φωνή μόνο γι' αυτή τη σκηνή (π.χ. διάλογος). Κενό: η φωνή του επεισοδίου. */
  voiceId?: string;
  /** Εφέ μόνο γι' αυτή τη σκηνή· κάθε άξονας που λείπει έρχεται από το επεισόδιο. */
  effects?: SceneEffects;
}

/** Μουσική υπόκρουση σε όλο το επεισόδιο, που χαμηλώνει αυτόματα όσο μιλά ο αφηγητής. */
export interface BackgroundMusic {
  url: string;
  name: string;
  /** Ένταση όταν δεν ακούγεται αφήγηση, 0 έως 1. */
  volume: number;
  /** Ένταση όσο ακούγεται αφήγηση, 0 έως 1. Αν είναι μεγαλύτερη από το volume, αγνοείται. */
  duckingVolume: number;
  /** Επανάληψη όταν το κομμάτι είναι μικρότερο από το βίντεο. */
  loop: boolean;
  durationInSeconds?: number;
  /** Κείμενο που πρέπει να μπει στην περιγραφή του βίντεο (π.χ. Free To Use). */
  attribution?: string;
  /** Η σελίδα του κομματιού, για αναφορά. */
  sourceUrl?: string;
}

/** Υλικό δημοσίευσης για YouTube και blog. */
export interface EpisodeSeo {
  youtubeTitles: string[];
  description: string;
  tags: string[];
  thumbnailPrompt: string;
  /** Άρθρο σε Markdown, π.χ. συνταγή με λαογραφία, υλικά και βήματα. */
  blogArticleMarkdown?: string;
}

/**
 * Σειρά μέσα σε ένα κανάλι (π.χ. «Παραμύθια του Αισώπου» στο κανάλι Παιδικά). Προαιρετική: ένα
 * επεισόδιο μπορεί να μην ανήκει σε καμία σειρά.
 */
export interface Series {
  /** "series-" + 10 hex. */
  id: string;
  /** Το κανάλι (preset) στο οποίο ανήκει. */
  channelId: PresetId;
  name: string;
  description?: string;
  /** Η φωνή που παίρνει κάθε νέο επεισόδιο της σειράς (αλλάζει μετά ανά επεισόδιο). */
  defaultVoiceId?: string;
  /** ISO 8601. */
  createdAt?: string;
}

/** Πού βρίσκεται ένα επεισόδιο στην παραγωγή. Το υπολογίζει ο server σε κάθε αποθήκευση. */
export type EpisodeStatus = "draft" | "audio-ready" | "exported";

export interface Episode {
  id: string;
  title: string;
  presetId: PresetId;
  scenes: Scene[];
  backgroundMusic?: BackgroundMusic;
  seo?: EpisodeSeo;
  // Εμφάνιση: όταν ένα πεδίο λείπει, ισχύει το default του καναλιού (lib/episode-look.ts).
  /** Στυλ υποτίτλων μόνο γι' αυτό το επεισόδιο. */
  subtitleStyleOverride?: SubtitleStyleId;
  /** Στυλ καρτών μόνο γι' αυτό το επεισόδιο. */
  cardThemeOverride?: CardThemeId;
  /** Φωνή αφήγησης του επεισοδίου. Κενό: η προεπιλεγμένη φωνή του καναλιού. */
  voiceId?: string;
  /** Η σειρά του καναλιού όπου ανήκει. Κενό: χωρίς σειρά (όπως όλα τα παλιά επεισόδια). */
  seriesId?: string;
  visualEffect?: VisualEffectId;
  /**
   * Εφέ εικόνας όλου του επεισοδίου (κίνηση, φίλτρο, overlay, μετάβαση), συνήθως από ένα Style
   * Pack. Λείπει: η εμφάνιση που είχαν πάντα τα επεισόδια.
   */
  effects?: SceneEffects;
  /** Intro / Outro βίντεο μόνο γι' αυτό το επεισόδιο. Λείπει: ό,τι ορίζει το κανάλι. */
  brandClips?: BrandClipsConfig;
  /** Λεπτή μπάρα προόδου. Default: ναι στα 9:16, όχι στα 16:9. */
  showProgressBar?: boolean;
  /** Διακριτικό κείμενο στη γωνία. Κενό = χωρίς υδατογράφημα. */
  watermarkText?: string;
  transitionSfx?: TransitionSfx;
  // Βιβλιοθήκη επεισοδίων (Milestone 5). Τα γράφει μόνο ο server: όσα στέλνει ο browser αγνοούνται,
  // ώστε μια αυτόματη αποθήκευση να μη σβήσει ποτέ ένα export ή ένα thumbnail.
  status?: EpisodeStatus;
  /** ISO 8601, η τελευταία αποθήκευση. */
  updatedAt?: string;
  /** Το τελευταίο MP4 του επεισοδίου. */
  exportedVideoUrl?: string;
  /** Το thumbnail 1280×720 του Thumbnail Studio. */
  thumbnailUrl?: string;
  /** Αποτύπωμα του περιεχομένου που έγινε render: όσο δεν αλλάζει, το status μένει "exported". */
  exportFingerprint?: string;
}
