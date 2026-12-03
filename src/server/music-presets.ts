import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { encodeWavMono16 } from "./audio/wav";
import { UserFacingError } from "./http";
import type { MusicPresetInfo, MusicTrack } from "../lib/music";
import { mediaPath } from "./paths";

const SAMPLE_RATE = 22_050;

interface PresetDefinition extends MusicPresetInfo {
  seconds: number;
  synthesize: (seconds: number) => Float32Array;
}

/**
 * Στρογγυλεύει τη συχνότητα ώστε να χωρά ακέραιος αριθμός κύκλων στο κομμάτι: έτσι η
 * επανάληψη (loop) δεν κάνει «κλικ» στο σημείο που το κομμάτι ξαναρχίζει.
 */
const loopable = (hz: number, seconds: number) =>
  Math.round(hz * seconds) / seconds;

/** Αργές συγχορδίες Am, F, C, G με ομαλή μετάβαση από τη μία στην άλλη. */
function ambientPad(seconds: number): Float32Array {
  const chords = [
    [220, 261.63, 329.63],
    [174.61, 220, 261.63],
    [130.81, 164.81, 196],
    [196, 246.94, 293.66],
  ].map((chord) => chord.map((hz) => loopable(hz, seconds)));
  const chordSeconds = seconds / chords.length;
  const samples = new Float32Array(Math.round(seconds * SAMPLE_RATE));

  for (let i = 0; i < samples.length; i++) {
    const t = i / SAMPLE_RATE;
    let value = 0;
    chords.forEach((chord, index) => {
      // Ημιτονοειδές «παράθυρο» γύρω από το κέντρο κάθε συγχορδίας, κυκλικά στο τέλος του κομματιού.
      const center = (index + 0.5) * chordSeconds;
      let distance = Math.abs(t - center);
      distance = Math.min(distance, seconds - distance);
      const weight =
        Math.cos(Math.min(1, distance / chordSeconds) * (Math.PI / 2)) ** 2;
      if (weight === 0) return;
      for (const hz of chord) {
        value +=
          weight *
          (Math.sin(2 * Math.PI * hz * t) +
            0.25 * Math.sin(2 * Math.PI * 2 * hz * t));
      }
    });
    samples[i] = value * 0.16;
  }
  return samples;
}

/** Απαλό «τύμπανο» στα 100 BPM πάνω σε ένα χαμηλό pad σε Mi ελάσσονα. */
function softPulse(seconds: number): Float32Array {
  const beatSeconds = 0.6;
  const pad = [164.81, 196, 246.94].map((hz) => loopable(hz, seconds));
  const samples = new Float32Array(Math.round(seconds * SAMPLE_RATE));

  for (let i = 0; i < samples.length; i++) {
    const t = i / SAMPLE_RATE;
    const sinceBeat = t % beatSeconds;
    const kickHz = 50 + 70 * Math.exp(-sinceBeat * 30);
    const kick =
      Math.sin(2 * Math.PI * kickHz * sinceBeat) * Math.exp(-sinceBeat * 9);
    let chord = 0;
    for (const hz of pad) chord += Math.sin(2 * Math.PI * hz * t);
    samples[i] = kick * 0.5 + chord * 0.07;
  }
  return samples;
}

const PRESETS: readonly PresetDefinition[] = [
  {
    id: "ambient-pad",
    name: "Ήρεμο ambient",
    description: "Αργές συγχορδίες, για αφήγηση ιστορίας ή παραμύθι",
    seconds: 16,
    synthesize: ambientPad,
  },
  {
    id: "soft-pulse",
    name: "Απαλός ρυθμός",
    description: "Ελαφρύς παλμός στα 100 BPM, για explainers",
    // 16 χτύποι των 0,6 δευτερολέπτων: το loop πέφτει πάντα πάνω στον ρυθμό.
    seconds: 9.6,
    synthesize: softPulse,
  },
];

export function listMusicPresets(): MusicPresetInfo[] {
  return PRESETS.map(({ id, name, description }) => ({
    id,
    name,
    description,
  }));
}

/** Φτιάχνει το WAV την πρώτη φορά και μετά επαναχρησιμοποιεί το ίδιο αρχείο. */
export async function getMusicPresetTrack(id: string): Promise<MusicTrack> {
  const preset = PRESETS.find((p) => p.id === id);
  if (!preset) throw new UserFacingError("Άγνωστο έτοιμο κομμάτι.", 404);

  const fileName = `preset-${preset.id}.wav`;
  const filePath = mediaPath("music", fileName);
  if (!filePath) throw new UserFacingError("Μη έγκυρο όνομα αρχείου.");
  const exists = await access(filePath).then(
    () => true,
    () => false,
  );
  if (!exists) {
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(
      filePath,
      encodeWavMono16(preset.synthesize(preset.seconds), SAMPLE_RATE),
    );
  }
  return {
    url: `/music/${fileName}`,
    name: preset.name,
    durationInSeconds: Math.round(preset.seconds * SAMPLE_RATE) / SAMPLE_RATE,
  };
}

export function isPresetMusicUrl(url: string): boolean {
  return url.startsWith("/music/preset-");
}
