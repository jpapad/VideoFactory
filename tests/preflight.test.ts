import { describe, expect, it } from "vitest";
import {
  countPreflightWarnings,
  MAX_CHARS_PER_SECOND,
  runPreflight,
  SAFE_ZONE_LIMITS,
  type PreflightCheck,
} from "@/lib/preflight";
import { getTtsInput } from "@/lib/scene";
import { getPreset } from "@/presets";
import type { ChannelPreset, Episode, Scene } from "@/types/episode";

const history = getPreset("history-16-9");
const shorts = getPreset("explainer-shorts-9-16");
const RULES = [] as const;

/** Μια σκηνή χωρίς κανένα πρόβλημα. */
const good = (id: string, order: number, patch: Partial<Scene> = {}): Scene => {
  const scene: Scene = {
    id,
    order,
    title: `Σκηνή ${order + 1}`,
    narrationText: "Ο Δαίδαλος έφτιαξε φτερά.",
    ttsText: "",
    imageUrl: `/assets/${id}.png`,
    motionType: "zoom-in",
    durationInSeconds: 4,
    audioUrl: `/audio/${id}.mp3`,
    ...patch,
  };
  return {
    ...scene,
    audioMeta: scene.audioUrl
      ? {
          durationInSeconds: 3.5,
          sourceText: getTtsInput(scene, RULES),
          provider: "elevenlabs",
        }
      : undefined,
    ...(patch.audioMeta ? { audioMeta: patch.audioMeta } : {}),
  };
};

const episode = (scenes: Scene[], patch: Partial<Episode> = {}): Episode => ({
  id: "ep",
  title: "Δοκιμή",
  presetId: "history-16-9",
  scenes,
  ...patch,
});

const run = (ep: Episode, preset: ChannelPreset = history) =>
  runPreflight({ episode: ep, preset, rules: RULES });
const find = (checks: PreflightCheck[], id: PreflightCheck["id"]) =>
  checks.find((item) => item.id === id)!;

describe("Pre-Flight QA", () => {
  it("επεισόδιο χωρίς προβλήματα: 4 έλεγχοι ok, καμία προειδοποίηση", () => {
    const checks = run(episode([good("a", 0), good("b", 1)]));
    expect(checks.map((item) => item.id)).toEqual([
      "images",
      "audio",
      "subtitles",
      "safe-zones",
    ]);
    expect(checks.every((item) => item.status === "ok")).toBe(true);
    expect(countPreflightWarnings(checks)).toBe(0);
  });

  it("εικόνες: κάθε σκηνή χωρίς εικόνα, με τη σειρά των σκηνών", () => {
    const checks = run(
      episode([good("b", 1, { imageUrl: "" }), good("a", 0, { imageUrl: "" }), good("c", 2)]),
    );
    const images = find(checks, "images");
    expect(images.status).toBe("warning");
    expect(images.issues.map((issue) => issue.sceneId)).toEqual(["a", "b"]);
    expect(images.issues[0].label).toBe("Σκηνή 1 «Σκηνή 1»");
    expect(images.summary).toBe("2 σκηνές χωρίς εικόνα.");
  });

  it("ήχος: χωρίς ήχο, παλιός ήχος, κομμένη αφήγηση, δοκιμαστικός τόνος", () => {
    const missing = good("missing", 0, { audioUrl: undefined });
    const stale = good("stale", 1);
    stale.narrationText = "Άλλαξε το κείμενο μετά τον ήχο.";
    const clipped = good("clipped", 2, {
      audioMeta: { durationInSeconds: 6, sourceText: "Ο Δαίδαλος έφτιαξε φτερά.", provider: "elevenlabs" },
    });
    const placeholder = good("placeholder", 3, {
      audioMeta: { durationInSeconds: 2, sourceText: "Ο Δαίδαλος έφτιαξε φτερά.", provider: "placeholder" },
    });
    const silent = good("silent", 4, { narrationText: "", audioUrl: undefined });
    const audio = find(run(episode([missing, stale, clipped, placeholder, silent])), "audio");
    const messages = Object.fromEntries(
      audio.issues.map((issue) => [issue.sceneId, issue.message]),
    );
    expect(messages.missing).toMatch(/Χωρίς ήχο/);
    expect(messages.stale).toMatch(/παλιότερο κείμενο/);
    expect(messages.clipped).toMatch(/κόβει 2,0 δευτ\./);
    expect(messages.placeholder).toMatch(/Δοκιμαστικός τόνος/);
    // Σκηνή χωρίς κείμενο δεν χρειάζεται αφήγηση.
    expect(messages.silent).toBeUndefined();
  });

  it("όσο φορτώνει το λεξικό (rules = null) δεν κρίνεται ο «παλιός» ήχος", () => {
    const stale = good("stale", 0);
    stale.narrationText = "Άλλαξε το κείμενο.";
    const checks = runPreflight({ episode: episode([stale]), preset: history, rules: null });
    expect(find(checks, "audio").status).toBe("ok");
  });

  it(`υπότιτλοι: πάνω από ${MAX_CHARS_PER_SECOND} χαρακτήρες/δευτ. ή πολύ μεγάλο κείμενο`, () => {
    const dense = good("dense", 0, { narrationText: "α".repeat(100), durationInSeconds: 3 });
    const long = good("long", 1, { narrationText: "λέξη ".repeat(60).trim(), durationInSeconds: 30 });
    const fine = good("fine", 2, { narrationText: "α".repeat(60), durationInSeconds: 3 });
    const subtitles = find(run(episode([dense, long, fine])), "subtitles");
    expect(subtitles.issues.map((issue) => issue.sceneId)).toEqual(["dense", "long"]);
    expect(subtitles.issues[0].message).toMatch(/^33 χαρακτήρες το δευτερόλεπτο/);
    expect(subtitles.issues[1].message).toMatch(/Χώρισέ τη στα δύο/);
  });

  it("safe zones: δεν αφορούν τα 16:9", () => {
    const longCard = good("a", 0, {
      overlayCard: { type: "title-card", heading: "x".repeat(60) },
    });
    const safe = find(run(episode([longCard], { watermarkText: "Κανάλι" })), "safe-zones");
    expect(safe).toMatchObject({ status: "ok", summary: "Δεν αφορά τα 16:9." });
  });

  it("safe zones στα 9:16: μεγάλες κάρτες και υδατογράφημα", () => {
    const limits = SAFE_ZONE_LIMITS;
    const scenes = [
      good("title", 0, { overlayCard: { type: "title-card", heading: "x".repeat(limits.titleCardHeading + 1) } }),
      good("items", 1, {
        overlayCard: {
          type: "ingredients",
          items: Array.from({ length: limits.ingredientsItems + 1 }, (_, i) => `υλικό ${i}`),
        },
      }),
      good("fact", 2, { overlayCard: { type: "fact-callout", heading: "x".repeat(limits.cardHeading + 1) } }),
      good("end", 3, {
        overlayCard: { type: "end-screen-cta", subheading: "x".repeat(limits.endScreenNext + 1) },
      }),
      good("ok-card", 4, { overlayCard: { type: "lower-third", heading: "Κυρία Ελένη", subheading: "Αμοργός" } }),
    ];
    const safe = find(
      run(episode(scenes, { presetId: shorts.id, watermarkText: "@kanali" }), shorts),
      "safe-zones",
    );
    expect(safe.status).toBe("warning");
    expect(safe.issues.map((issue) => issue.sceneId ?? issue.label)).toEqual([
      "title",
      "items",
      "fact",
      "end",
      "Υδατογράφημα",
    ]);
  });

  it("safe zones στα 9:16: μικρές κάρτες, χωρίς υδατογράφημα, ok", () => {
    const scenes = [
      good("a", 0, { overlayCard: { type: "title-card", heading: "Ο Ίκαρος" } }),
      good("b", 1, { overlayCard: { type: "ingredients", items: ["αλεύρι", "νερό"] } }),
    ];
    expect(find(run(episode(scenes), shorts), "safe-zones").status).toBe("ok");
  });
});
