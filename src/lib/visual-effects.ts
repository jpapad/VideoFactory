// Τα ατμοσφαιρικά εφέ υπολογίζονται μόνο από το frame και σταθερά seeds: ίδιο frame = ίδια εικόνα,
// σε κάθε render, σε κάθε υπολογιστή και με οποιαδήποτε σειρά rendering. Γι' αυτό δεν
// χρησιμοποιείται ποτέ Math.random(). Χωρίς Remotion, ώστε να ελέγχονται με tests.
import type { VisualEffectId } from "../types/episode";

/** mulberry32: μικρός, γρήγορος PRNG με seed. Το ίδιο seed δίνει πάντα την ίδια ακολουθία. */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * Εφέ που είναι σωματίδια. Το "sun-bokeh" είναι τα χρυσά bokeh του "sunbeams" (που έχει και
 * δέσμες φωτός), οπότε δεν είναι ξεχωριστή επιλογή στο UI.
 */
export type ParticleEffect =
  | "gold-dust"
  | "storybook-sparkles"
  | "warm-embers"
  | "sun-bokeh";

/** Ποια εφέ ζωγραφίζονται μόνο ως σωματίδια. */
export const PARTICLE_ONLY_EFFECTS = [
  "gold-dust",
  "storybook-sparkles",
  "warm-embers",
] as const satisfies readonly (VisualEffectId & ParticleEffect)[];

export interface Particle {
  /** Αρχική θέση, 0..1 του πλάτους και του ύψους. */
  x: number;
  y: number;
  /** Μέγεθος ως ποσοστό της μικρής πλευράς του καρέ. */
  size: number;
  /** Ύψη καρέ ανά δευτερόλεπτο που ανεβαίνει. */
  rise: number;
  /** Πλάτος και συχνότητα της πλάγιας αιώρησης. */
  sway: number;
  swayHz: number;
  /** Συχνότητα του «τρεμοπαίγματος» (Hz) και φάση του. */
  twinkleHz: number;
  phase: number;
  /** Θολό «bokeh» στο βάθος ή καθαρό σωματίδιο μπροστά. */
  soft: boolean;
  /** Δείκτης στην παλέτα χρωμάτων του εφέ. */
  tone: number;
  spin: number;
}

interface ParticleRecipe {
  count: number;
  seed: number;
  size: [number, number];
  rise: [number, number];
  softShare: number;
  tones: number;
}

const RECIPES: Record<ParticleEffect, ParticleRecipe> = {
  "gold-dust": {
    count: 48,
    seed: 0x601d,
    size: [0.0016, 0.0055],
    rise: [0.008, 0.03],
    softShare: 0.22,
    tones: 2,
  },
  "storybook-sparkles": {
    count: 30,
    seed: 0x5a1e,
    size: [0.014, 0.032],
    rise: [0.004, 0.014],
    softShare: 0,
    tones: 3,
  },
  // Milestone 6: πιο γρήγορες, μικρές σπίθες που σβήνουν καθώς ανεβαίνουν.
  "warm-embers": {
    count: 42,
    seed: 0xe3be,
    size: [0.0032, 0.0072],
    rise: [0.05, 0.13],
    softShare: 0.14,
    tones: 3,
  },
  // Μεγάλα, θολά, σχεδόν ακίνητα φωτεινά δισκάκια.
  "sun-bokeh": {
    count: 14,
    seed: 0x5b0c,
    size: [0.007, 0.016],
    rise: [0.002, 0.006],
    softShare: 1,
    tones: 2,
  },
};

const lerp = (from: number, to: number, t: number) => from + (to - from) * t;

/** Τα σωματίδια ενός εφέ: πάντα τα ίδια για το ίδιο εφέ. */
export function createParticles(effect: ParticleEffect): Particle[] {
  const recipe = RECIPES[effect];
  const random = createRandom(recipe.seed);
  return Array.from({ length: recipe.count }, () => {
    const soft = random() < recipe.softShare;
    return {
      x: random(),
      y: random(),
      size: lerp(recipe.size[0], recipe.size[1], random()) * (soft ? 3.2 : 1),
      rise: lerp(recipe.rise[0], recipe.rise[1], random()) * (soft ? 0.5 : 1),
      sway: lerp(0.004, 0.02, random()),
      swayHz: lerp(0.05, 0.2, random()),
      twinkleHz: lerp(0.15, 0.6, random()),
      phase: random() * Math.PI * 2,
      soft,
      tone: Math.floor(random() * recipe.tones),
      spin: lerp(-25, 25, random()),
    };
  });
}

export interface ParticleState {
  /** Κέντρο, 0..1 του πλάτους και του ύψους. */
  x: number;
  y: number;
  opacity: number;
  scale: number;
  rotation: number;
}

/** Το περιθώριο έξω από το καρέ, ώστε τα σωματίδια να μπαίνουν και να βγαίνουν ομαλά. */
const WRAP_MARGIN = 0.08;

const wrap = (value: number) => {
  const span = 1 + 2 * WRAP_MARGIN;
  return ((((value + WRAP_MARGIN) % span) + span) % span) - WRAP_MARGIN;
};

/**
 * Η θέση ενός σωματιδίου σε ένα frame. Ανεβαίνει αργά, αιωρείται και τρεμοπαίζει. Στα
 * «αστεράκια» το τρεμόπαιγμα γίνεται αναλαμπή: μεγαλώνουν, λάμπουν και σβήνουν.
 */
export function getParticleState(
  particle: Particle,
  frame: number,
  fps: number,
  effect: ParticleEffect,
): ParticleState {
  const t = frame / fps;
  const y = wrap(particle.y - t * particle.rise);
  const x =
    particle.x +
    Math.sin(t * particle.swayHz * Math.PI * 2 + particle.phase) *
      particle.sway;
  const wave =
    0.5 + 0.5 * Math.sin(t * particle.twinkleHz * Math.PI * 2 + particle.phase);
  // Σβήνουν κοντά στις άκρες, για να μην «κόβονται» μπαίνοντας ή βγαίνοντας.
  const edge = Math.min(1, Math.min(y + WRAP_MARGIN, 1 + WRAP_MARGIN - y) / 0.12);

  if (effect === "warm-embers") {
    // Τρεμοπαίζουν απότομα (σαν κάρβουνο) και πεθαίνουν στο πάνω μέρος του καρέ.
    const flicker = 0.35 + 0.65 * wave * wave;
    const life = Math.min(1, Math.max(0, (y - 0.05) / 0.45));
    // Ο «αέρας» της φωτιάς: λίγη πλάγια ολίσθηση όσο ανεβαίνουν.
    const drift = (1 - y) * particle.sway * 2.5;
    return {
      x: x + drift,
      y,
      opacity: (particle.soft ? 0.3 : 1) * flicker * life * edge,
      scale: 0.6 + 0.4 * life,
      rotation: 0,
    };
  }
  if (effect === "storybook-sparkles") {
    const flash = Math.max(0, wave * 1.6 - 0.6);
    return {
      x,
      y,
      opacity: Math.min(1, flash) * edge,
      scale: 0.35 + 0.65 * Math.min(1, flash),
      rotation: t * particle.spin,
    };
  }
  return {
    x,
    y,
    opacity: (particle.soft ? 0.16 + 0.22 * wave : 0.25 + 0.75 * wave) * edge,
    scale: 1,
    rotation: 0,
  };
}

/** Κόκκος φιλμ: πού μετατοπίζεται το μοτίβο θορύβου σε κάθε frame (σε pixels του tile). */
export function getGrainOffset(
  frame: number,
  tileSize: number,
): { x: number; y: number } {
  const random = createRandom(Math.imul(frame, 0x9e3779b1) ^ 0x9e37);
  return {
    x: Math.floor(random() * tileSize),
    y: Math.floor(random() * tileSize),
  };
}

export interface FilmDefects {
  /** Πόσο σκοτεινιάζει όλο το καρέ (τρεμόπαιγμα προβολέα), 0..1. */
  flicker: number;
  /** Λεπτές κάθετες γρατσουνιές (x 0..1, αδιαφάνεια). */
  scratches: { x: number; opacity: number }[];
  /** Κόκκοι σκόνης (x, y 0..1, μέγεθος ως ποσοστό του καρέ). */
  specks: { x: number; y: number; size: number }[];
}

/** Τα «ελαττώματα» του φιλμ σε ένα frame. Σπάνια και διακριτικά. */
export function getFilmDefects(frame: number): FilmDefects {
  const random = createRandom(Math.imul(frame, 0x85ebca6b) ^ 0x51f1);
  const flicker = 0.015 + random() * 0.035;
  const scratches =
    random() < 0.18 ? [{ x: random(), opacity: 0.08 + random() * 0.12 }] : [];
  const specks =
    random() < 0.3
      ? Array.from({ length: 1 + Math.floor(random() * 2) }, () => ({
          x: random(),
          y: random(),
          size: 0.0015 + random() * 0.003,
        }))
      : [];
  return { flicker, scratches, specks };
}

/** Η πρόοδος του βίντεο, 0 στο πρώτο frame και 1 στο τελευταίο. */
export function getProgress(frame: number, totalFrames: number): number {
  if (totalFrames <= 1) return 1;
  return Math.min(1, Math.max(0, frame / (totalFrames - 1)));
}

// --- Ατμός (Milestone 6)

/** Η μέγιστη αδιαφάνεια μιας «κορδέλας» ατμού: ορατή και σε φωτεινό πιάτο, ποτέ θολό καρέ. */
export const MAX_STEAM_OPACITY = 0.55;

export interface SteamWisp {
  /** Κέντρο στον οριζόντιο άξονα, 0..1. */
  x: number;
  /** Πάχος της «κορδέλας» ως ποσοστό της μικρής πλευράς. */
  width: number;
  /** Ύψος της ως ποσοστό του ύψους του καρέ. */
  length: number;
  /** Κύκλοι ζωής ανά δευτερόλεπτο (μία ζωή = από κάτω μέχρι να σβήσει). */
  rate: number;
  /** Πού βρίσκεται στον κύκλο της στο frame 0, 0..1. */
  phase: number;
  sway: number;
  swayHz: number;
  /** Πόσο «στρίβει» η καμπύλη. */
  curl: number;
}

export function createSteamWisps(): SteamWisp[] {
  const random = createRandom(0x57ea);
  return Array.from({ length: 10 }, () => ({
    x: lerp(0.15, 0.85, random()),
    width: lerp(0.014, 0.03, random()),
    length: lerp(0.26, 0.42, random()),
    rate: lerp(0.07, 0.13, random()),
    phase: random(),
    sway: lerp(0.015, 0.04, random()),
    swayHz: lerp(0.08, 0.2, random()),
    curl: lerp(-1, 1, random()),
  }));
}

export interface SteamWispState {
  /** Το κέντρο της κορδέλας, 0..1 του πλάτους και του ύψους. */
  x: number;
  y: number;
  /** Πόσο έχει προχωρήσει η ζωή της, 0..1. */
  life: number;
  opacity: number;
  /** Μεγαλώνει καθώς ανεβαίνει και απλώνει. */
  scale: number;
  /** Πλάγια κάμψη της κορυφής σε σχέση με τη βάση, ως ποσοστό του πλάτους. */
  bend: number;
}

/** Ο ατμός ανεβαίνει αργά από το κάτω μέρος, απλώνει, λυγίζει και σβήνει. */
export function getSteamWispState(
  wisp: SteamWisp,
  frame: number,
  fps: number,
): SteamWispState {
  const t = frame / fps;
  const cycle = t * wisp.rate + wisp.phase;
  const life = cycle - Math.floor(cycle);
  const sway = Math.sin(t * wisp.swayHz * Math.PI * 2 + wisp.phase * 6.283);
  return {
    x: wisp.x + sway * wisp.sway,
    y: 1.02 - life * 0.75,
    life,
    // Εμφανίζεται και σβήνει ομαλά: ποτέ απότομα στην αρχή ή στο τέλος του κύκλου.
    opacity: MAX_STEAM_OPACITY * Math.pow(Math.sin(Math.PI * life), 1.6),
    scale: 0.7 + 0.9 * life,
    bend: (wisp.curl * 0.6 + sway * 0.5) * wisp.sway * 4 * (0.4 + life),
  };
}

// --- Ηλιαχτίδες (Milestone 6)

export interface Sunbeam {
  /** Γωνία της δέσμης σε μοίρες, από την πηγή φωτός πάνω αριστερά. */
  angle: number;
  /** Πλάτος σε μοίρες. */
  spread: number;
  intensity: number;
  breatheHz: number;
  phase: number;
}

export function createSunbeams(): Sunbeam[] {
  const random = createRandom(0x5bea);
  return Array.from({ length: 6 }, (_, index) => ({
    // Μοιρασμένες ομοιόμορφα, με λίγη τυχαιότητα, ώστε να μην πέφτουν η μία πάνω στην άλλη.
    angle: 18 + index * 11 + lerp(-3, 3, random()),
    spread: lerp(2.5, 6, random()),
    intensity: lerp(0.55, 1, random()),
    breatheHz: lerp(0.05, 0.14, random()),
    phase: random() * Math.PI * 2,
  }));
}

/** Πόσο φωτεινή είναι μια δέσμη σε ένα frame (0..1) και πόσο έχει μετακινηθεί (μοίρες). */
export function getSunbeamState(
  beam: Sunbeam,
  frame: number,
  fps: number,
): { opacity: number; angle: number } {
  const t = frame / fps;
  const breathe = 0.5 + 0.5 * Math.sin(t * beam.breatheHz * Math.PI * 2 + beam.phase);
  return {
    opacity: beam.intensity * (0.35 + 0.65 * breathe),
    // Πολύ αργή αιώρηση, σαν σύννεφο που περνά μπροστά από τον ήλιο.
    angle: beam.angle + Math.sin(t * 0.04 * Math.PI * 2 + beam.phase) * 1.5,
  };
}

// --- Βροχή & ομίχλη (overlay «rain-mist» των εφέ σκηνής)

export interface RainDrop {
  /** Αρχική θέση, 0..1 του πλάτους και του ύψους. */
  x: number;
  y: number;
  /** Μήκος της γραμμής ως ποσοστό του ύψους του καρέ. */
  length: number;
  /** Ύψη καρέ ανά δευτερόλεπτο. */
  speed: number;
  opacity: number;
  /** Πιο λεπτές και αχνές σταγόνες στο βάθος. */
  far: boolean;
}

export const RAIN_DROP_COUNT = 90;
/** Η κλίση της βροχής: οριζόντια μετατόπιση ανά μονάδα κάθετης. */
export const RAIN_SLANT = 0.18;

export function createRainDrops(count = RAIN_DROP_COUNT, seed = 4021): RainDrop[] {
  const random = createRandom(seed);
  return Array.from({ length: count }, () => {
    const far = random() < 0.55;
    return {
      x: random(),
      y: random(),
      length: far ? 0.025 + random() * 0.025 : 0.045 + random() * 0.04,
      speed: far ? 0.9 + random() * 0.4 : 1.5 + random() * 0.6,
      opacity: far ? 0.14 + random() * 0.1 : 0.22 + random() * 0.16,
      far,
    };
  });
}

/** Η θέση μιας σταγόνας σε ένα frame: πέφτει και ξαναμπαίνει από πάνω (0..1, χωρίς Math.random). */
export function getRainDropState(
  drop: RainDrop,
  frame: number,
  fps: number,
): { x: number; y: number } {
  const travel = (drop.y + (frame / fps) * drop.speed) % (1 + drop.length);
  const y = travel - drop.length;
  const x = (((drop.x + y * RAIN_SLANT) % 1) + 1) % 1;
  return { x, y };
}

/** Η ομίχλη κυλά αργά οριζόντια: μετατόπιση (σε ποσοστό) των δύο στρωμάτων της. */
export function getMistDrift(frame: number, fps: number): [number, number] {
  const seconds = frame / fps;
  return [Math.sin(seconds * 0.11) * 6, Math.cos(seconds * 0.07) * 8];
}
