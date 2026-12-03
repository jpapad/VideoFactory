// Τα built-in ηχητικά εφέ μετάβασης. Συντίθενται εδώ, από μαθηματικά και θόρυβο με σταθερό seed:
// χωρίς samples τρίτων (άρα χωρίς πνευματικά δικαιώματα), 100% offline, και πάντα ίδια bytes.
// Τα αρχεία βρίσκονται στο public/sfx/ και, αν λείπουν, ξαναφτιάχνονται την πρώτη φορά που ζητηθούν.
import { access, mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  SFX_SPECS,
  SFX_SOUNDS,
  type SfxSound,
} from "../lib/episode-look";
import { createRandom } from "../lib/visual-effects";
import { encodeWavMono16 } from "./audio/wav";
import { projectPath } from "./paths";

export const SFX_SAMPLE_RATE = 44_100;
const SR = SFX_SAMPLE_RATE;
const TAU = Math.PI * 2;

/** Zero-delay-feedback state variable filter: σταθερό σε κάθε συχνότητα, ακόμη κι όταν αλλάζει. */
function createSvf() {
  let ic1 = 0;
  let ic2 = 0;
  return (x: number, cutoff: number, q: number) => {
    const g = Math.tan((Math.PI * Math.min(cutoff, SR * 0.45)) / SR);
    const k = 1 / q;
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    const v3 = x - ic2;
    const v1 = a1 * ic1 + a2 * v3;
    const v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1;
    ic2 = 2 * v2 - ic2;
    return { low: v2, band: v1, high: x - k * v1 - v2 };
  };
}

function createOnePoleLowpass(cutoff: number) {
  const a = 1 - Math.exp((-TAU * cutoff) / SR);
  let y = 0;
  return (x: number) => (y += a * (x - y));
}

/** Θόρυβος με seed: ο ίδιος σε κάθε σύνθεση. */
function createNoise(seed: number) {
  const random = createRandom(seed);
  return () => random() * 2 - 1;
}

/** Κανονικοποίηση στο peak (π.χ. 0.89 = -1 dBFS) και πολύ σύντομο fade στις άκρες, χωρίς «κλικ». */
function finish(
  samples: Float32Array,
  peak: number,
  fadeInSeconds = 0.002,
  fadeOutSeconds = 0.03,
): Float32Array {
  let max = 0;
  for (const value of samples) max = Math.max(max, Math.abs(value));
  const gain = max > 0 ? peak / max : 0;
  const fadeIn = Math.round(fadeInSeconds * SR);
  const fadeOut = Math.round(fadeOutSeconds * SR);
  for (let i = 0; i < samples.length; i++) {
    let edge = 1;
    if (i < fadeIn) edge = i / fadeIn;
    const fromEnd = samples.length - 1 - i;
    if (fromEnd < fadeOut) edge = Math.min(edge, fromEnd / fadeOut);
    samples[i] *= gain * edge;
  }
  return samples;
}

/** Θόρυβος που περνά από bandpass με κέντρο που ανεβαίνει και ξαναπέφτει: κάτι που περνά δίπλα σου. */
function whoosh(seconds: number, peakSeconds: number): Float32Array {
  const samples = new Float32Array(Math.round(seconds * SR));
  const noise = createNoise(0x3005);
  const band = createSvf();
  const body = createOnePoleLowpass(420);
  for (let i = 0; i < samples.length; i++) {
    const t = i / SR;
    const rising = t < peakSeconds;
    const phase = rising
      ? t / peakSeconds
      : (t - peakSeconds) / (seconds - peakSeconds);
    const envelope = rising ? phase ** 2.2 : (1 - phase) ** 1.7;
    const cutoff = rising ? 320 * (2900 / 320) ** phase : 2900 * (850 / 2900) ** phase;
    const n = noise();
    samples[i] =
      envelope * (band(n, cutoff, 1.3).band * 1.6 + body(n) * 0.4);
  }
  return finish(samples, 0.89);
}

/** Χαρτί που γυρίζει: απαλό «σουίς», τριξίματα και ένα «φλικ» τη στιγμή που περνά η σελίδα. */
function pageTurn(seconds: number, peakSeconds: number): Float32Array {
  const samples = new Float32Array(Math.round(seconds * SR));
  const noise = createNoise(0x9a6e);
  const random = createRandom(0x7e11);
  const swish = createSvf();
  const crackleFilter = createSvf();

  // Τα τριξίματα: σύντομοι κόκκοι θορύβου, πιο πυκνοί καθώς πλησιάζει το «φλικ».
  const grains = Array.from({ length: 46 }, () => {
    const at = peakSeconds * Math.sqrt(random()) * 1.05 + random() * 0.18;
    return {
      start: Math.round(at * SR),
      length: Math.round((0.003 + random() * 0.007) * SR),
      gain: 0.25 + random() * 0.75,
    };
  });
  const crackle = new Float32Array(samples.length);
  for (const grain of grains) {
    for (let j = 0; j < grain.length; j++) {
      const index = grain.start + j;
      if (index >= crackle.length) break;
      crackle[index] += grain.gain * Math.exp((-5 * j) / grain.length);
    }
  }

  for (let i = 0; i < samples.length; i++) {
    const t = i / SR;
    const rising = t < peakSeconds;
    const envelope = rising
      ? (t / peakSeconds) ** 1.5
      : Math.exp(-(t - peakSeconds) / 0.09);
    const flickTime = t - peakSeconds;
    const flick =
      flickTime >= 0 ? Math.exp(-flickTime / 0.012) * 1.3 : 0;
    const n = noise();
    const cutoff = 1700 + 2200 * (rising ? t / peakSeconds : 1);
    samples[i] =
      envelope * swish(n, cutoff, 0.9).band * 1.4 +
      (crackle[i] * 0.55 + flick) * crackleFilter(n, 4800, 0.8).band;
  }
  return finish(samples, 0.7);
}

/** Κινηματογραφικό «χτύπημα»: βαθύ boom που πέφτει σε τόνο, κρότος, και ουρά σαν από μεγάλη αίθουσα. */
function cinematicHit(seconds: number): Float32Array {
  const length = Math.round(seconds * SR);
  const boom = new Float32Array(length);
  const texture = new Float32Array(length);
  const noise = createNoise(0xb007);
  const thump = createOnePoleLowpass(900);
  const rumble = createOnePoleLowpass(180);
  const snap = createSvf();
  let phase = 0;

  for (let i = 0; i < length; i++) {
    const t = i / SR;
    // Ο τόνος πέφτει από ~110 σε 42 Hz. Η δεύτερη αρμονική ακούγεται και σε μικρά ηχεία.
    phase += (TAU * (42 + 68 * Math.exp(-t / 0.12))) / SR;
    const attack = Math.min(1, t / 0.003);
    boom[i] =
      (Math.sin(phase) + 0.3 * Math.sin(2 * phase)) *
      attack *
      Math.exp(-t / 0.55);
    const n = noise();
    texture[i] =
      thump(n) * Math.exp(-t / 0.08) * 2.2 +
      snap(n, 5200, 0.7).high * Math.exp(-t / 0.004) * 0.9 +
      rumble(n) * Math.exp(-t / 0.7) * 1.6;
  }

  // «Χώρος» μόνο στον θόρυβο: στο χαμηλό boom οι αντηχήσεις θα ακύρωναν συχνότητες.
  for (const [delaySeconds, feedback] of [
    [0.037, 0.45],
    [0.053, 0.35],
  ] as const) {
    const delay = Math.round(delaySeconds * SR);
    for (let i = delay; i < length; i++) {
      texture[i] += texture[i - delay] * feedback;
    }
  }

  const mix = new Float32Array(length);
  let max = 0;
  for (let i = 0; i < length; i++) {
    mix[i] = boom[i] + texture[i] * 0.45;
    max = Math.max(max, Math.abs(mix[i]));
  }
  // Ήπιο saturation για «σώμα»: το σήμα φτάνει έως 1.3 πριν το tanh, άρα δεν τετραγωνίζει.
  const drive = max > 0 ? 1.3 / max : 0;
  for (let i = 0; i < length; i++) mix[i] = Math.tanh(mix[i] * drive);
  return finish(mix, 0.89, 0.001, 0.08);
}

/** Τα δείγματα (-1..1) ενός εφέ. Ίδια σε κάθε κλήση. */
export function synthesizeSfx(sound: SfxSound): Float32Array {
  const { seconds, peakSeconds } = SFX_SPECS[sound];
  switch (sound) {
    case "whoosh":
      return whoosh(seconds, peakSeconds);
    case "page-turn":
      return pageTurn(seconds, peakSeconds);
    case "cinematic-hit":
      return cinematicHit(seconds);
  }
}

export function encodeSfx(sound: SfxSound): Buffer {
  return encodeWavMono16(synthesizeSfx(sound), SFX_SAMPLE_RATE);
}

export function sfxFilePath(sound: SfxSound): string {
  return projectPath("public", "sfx", `${sound}.wav`);
}

/** Γράφει το εφέ στο public/sfx/ αν δεν υπάρχει, ατομικά (ποτέ μισογραμμένο αρχείο). */
export async function ensureSfxFile(sound: SfxSound): Promise<string> {
  const target = sfxFilePath(sound);
  const exists = () =>
    access(/*turbopackIgnore: true*/ target).then(
      () => true,
      () => false,
    );
  if (await exists()) return target;
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  try {
    await writeFile(/*turbopackIgnore: true*/ temporary, encodeSfx(sound));
    try {
      await rename(temporary, target);
    } catch (error) {
      // Δύο αιτήματα μαζί: αν το άλλο πρόλαβε να το γράψει (ίδια bytes), δεν πειράζει.
      if (!(await exists())) throw error;
    }
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
  return target;
}

export async function ensureSfxFiles(): Promise<string[]> {
  return Promise.all(SFX_SOUNDS.map(ensureSfxFile));
}
