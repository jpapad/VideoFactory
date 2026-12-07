import { access, copyFile, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { POST as importPOST } from "@/app/api/projects/import/route";
import { GET as packageGET, POST as packagePOST } from "@/app/api/projects/[id]/package/route";
import { PUT } from "@/app/api/projects/[id]/route";
import { filesWithPaths } from "@/components/studio/EpisodeLibraryDialog";
import { ProjectFolderPanel } from "@/components/studio/ProjectFolderPanel";
import { getTimelineAudioState, SceneTimeline } from "@/components/studio/SceneTimeline";
import { episodeReducer } from "@/lib/episode-reducer";
import {
  parseProjectManifest,
  PROJECT_FORMAT,
  PROJECT_SCHEMA_VERSION,
  projectFolderName,
  relativizePackageFiles,
  type ProjectManifest,
} from "@/lib/project-package";
import { getTtsInput } from "@/lib/scene";
import {
  computeSceneTimeline,
  estimateSpeechSeconds,
  formatSceneSeconds,
  formatTimecode,
  formatTimeRange,
  insertSceneAt,
  moveSceneTo,
} from "@/lib/scene-timeline";
import { buildCustomPreset } from "@/lib/preset-schema";
import { BUILT_IN_VOICES } from "@/lib/voices";
import { getPreset } from "@/presets";
import {
  createEpisode,
  markEpisodeExported,
  readEpisode,
  requireEpisode,
} from "@/server/episodes-store";
import { collectProjectPackage } from "@/server/project-package";
import { customPresetsStore } from "@/server/presets-store";
import { createZip, readZip } from "@/server/zip";
import type { Episode, Scene } from "@/types/episode";
import type { PronunciationRule } from "@/types/pronunciation";
import { FIXTURES, foreignRequests, localRequest, setupTempProject } from "./helpers";

const project = setupTempProject();
const file = (...segments: string[]) => path.join(project.root(), ...segments);
const exists = (target: string) =>
  access(target).then(
    () => true,
    () => false,
  );
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const PRESET = getPreset("history-16-9");
const NO_RULES: PronunciationRule[] = [];

function scene(id: string, order: number, patch: Partial<Scene> = {}): Scene {
  return {
    id,
    order,
    title: `Σκηνή ${id}`,
    narrationText: "",
    ttsText: "",
    imageUrl: "",
    motionType: "zoom-in",
    durationInSeconds: 5,
    ...patch,
  };
}

/** Δέκα λέξεις = 4 δευτερόλεπτα στα 2,5 λέξεις/δευτ. */
const TEN_WORDS = "ένα δύο τρία τέσσερα πέντε έξι επτά οκτώ εννιά δέκα";

async function rules(): Promise<PronunciationRule[]> {
  return JSON.parse(await readFile(file("data", "pronunciations.json"), "utf8")).rules;
}

async function copyFixture(fixture: string, relative: string) {
  const target = file("public", relative);
  await mkdir(path.dirname(target), { recursive: true });
  await copyFile(path.join(FIXTURES, fixture), target);
}

// --- Χρονικά σημεία

describe("Timeline σκηνών: χρονικά σημεία", () => {
  it("κάθε σκηνή ξεκινά εκεί που τελειώνει η προηγούμενη· διάρκεια από ήχο, χέρι ή λέξεις", () => {
    const scenes = [
      scene("a", 0, {
        narrationText: "Με ήχο",
        audioUrl: "/audio/a.mp3",
        audioMeta: { durationInSeconds: 6, sourceText: "Με ήχο", provider: "elevenlabs" },
        durationInSeconds: 6,
      }),
      scene("b", 1, { narrationText: TEN_WORDS }),
      scene("c", 2, { narrationText: "χειροκίνητη", durationInSeconds: 3.5, isDurationManual: true }),
      scene("d", 3, { durationInSeconds: 2 }),
    ];
    const result = computeSceneTimeline(scenes);
    expect(result.scenes.map(({ sceneId, startSec, durationSec, endSec, source }) => [
      sceneId,
      startSec,
      durationSec,
      endSec,
      source,
    ])).toEqual([
      ["a", 0, 6, 6, "audio"],
      ["b", 6, 4, 10, "estimate"],
      ["c", 10, 3.5, 13.5, "manual"],
      ["d", 13.5, 2, 15.5, "fixed"],
    ]);
    expect(result.totalSec).toBe(15.5);
    expect(result.estimated).toBe(true);
    expect(formatTimeRange(result.scenes[0])).toBe("00:00 – 00:06");
    expect(formatTimeRange(result.scenes[1])).toBe("00:06 – 00:10");
  });

  it("ακολουθεί το order των σκηνών, όχι τη σειρά του πίνακα", () => {
    const result = computeSceneTimeline([
      scene("late", 1, { durationInSeconds: 2 }),
      scene("early", 0, { durationInSeconds: 3 }),
    ]);
    expect(result.scenes.map((timing) => [timing.sceneId, timing.index, timing.startSec])).toEqual([
      ["early", 0, 0],
      ["late", 1, 3],
    ]);
    expect(result.estimated).toBe(false);
  });

  it("εκτίμηση από λέξεις: παύσεις <break>, κείμενο εκφώνησης πρώτα, τουλάχιστον 2″", () => {
    expect(estimateSpeechSeconds("")).toBe(0);
    expect(estimateSpeechSeconds("Γεια")).toBe(2);
    expect(estimateSpeechSeconds(TEN_WORDS)).toBe(4);
    expect(estimateSpeechSeconds(`${TEN_WORDS} <break time="1.5s" />`)).toBe(5.5);
    expect(estimateSpeechSeconds(`${TEN_WORDS} <break time="500ms"/>`)).toBe(4.5);
    // Το ttsText (με αριθμούς ολογράφως) μετρά, όχι οι υπότιτλοι.
    const timing = computeSceneTimeline([
      scene("t", 0, { narrationText: "500 γρ.", ttsText: TEN_WORDS }),
    ]).scenes[0];
    expect(timing.durationSec).toBe(4);
  });

  it("ήχος με χειροκίνητη διάρκεια: μετρά αυτή που όρισε ο χρήστης", () => {
    const timing = computeSceneTimeline([
      scene("m", 0, {
        audioUrl: "/audio/m.mp3",
        audioMeta: { durationInSeconds: 8, sourceText: "x", provider: "elevenlabs" },
        durationInSeconds: 3,
        isDurationManual: true,
      }),
    ]).scenes[0];
    expect([timing.durationSec, timing.source]).toEqual([3, "manual"]);
  });

  it("μορφή χρόνου: λεπτά:δευτερόλεπτα, ώρες όταν χρειάζεται, ≈ για εκτίμηση", () => {
    expect(formatTimecode(0)).toBe("00:00");
    expect(formatTimecode(6.4)).toBe("00:06");
    expect(formatTimecode(75)).toBe("01:15");
    expect(formatTimecode(3725)).toBe("1:02:05");
    expect(formatTimecode(Number.NaN)).toBe("00:00");
    expect(formatSceneSeconds({ durationSec: 6.25, source: "audio" })).toBe("6,3″");
    expect(formatSceneSeconds({ durationSec: 4, source: "estimate" })).toBe("≈4″");
  });

  it("κενό επεισόδιο: μηδενική διάρκεια", () => {
    expect(computeSceneTimeline([])).toEqual({ scenes: [], totalSec: 0, estimated: false });
  });
});

describe("Timeline σκηνών: αναδιάταξη, προσθήκη, αφαίρεση", () => {
  const base = (): Episode => ({
    id: "ep-timeline",
    title: "Timeline",
    presetId: PRESET.id,
    scenes: [
      scene("a", 0, { durationInSeconds: 2, imageUrl: "/assets/a.png" }),
      scene("b", 1, { durationInSeconds: 3, audioUrl: "/audio/b.mp3" }),
      scene("c", 2, { durationInSeconds: 4 }),
    ],
  });
  const ids = (episode: Episode) => episode.scenes.map((s) => `${s.id}${s.order}`).join(" ");
  const starts = (episode: Episode) =>
    computeSceneTimeline(episode.scenes).scenes.map((t) => t.startSec);

  it("moveSceneTo: μετακίνηση σε οποιαδήποτε θέση, με νέο order", () => {
    const scenes = base().scenes;
    expect(moveSceneTo(scenes, "c", 0).map((s) => `${s.id}${s.order}`)).toEqual(["c0", "a1", "b2"]);
    expect(moveSceneTo(scenes, "a", 99).map((s) => s.id)).toEqual(["b", "c", "a"]);
    expect(moveSceneTo(scenes, "a", -5).map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(moveSceneTo(scenes, "nope", 1)).toEqual(scenes);
    // Οι σκηνές που δεν μετακινήθηκαν κρατούν το ίδιο αντικείμενο.
    expect(moveSceneTo(scenes, "b", 2)[0]).toBe(scenes[0]);
  });

  it("insertSceneAt: νέα σκηνή μετά την επιλεγμένη", () => {
    const scenes = insertSceneAt(base().scenes, scene("new", 0), 1);
    expect(scenes.map((s) => `${s.id}${s.order}`)).toEqual(["a0", "new1", "b2", "c3"]);
    expect(insertSceneAt([], scene("only", 5), 3).map((s) => s.order)).toEqual([0]);
  });

  it("reducer: τα χρονικά σημεία ξαναϋπολογίζονται αμέσως μετά από κάθε αλλαγή", () => {
    let episode = base();
    expect(starts(episode)).toEqual([0, 2, 5]);

    episode = episodeReducer(episode, { type: "move-scene-to", id: "c", index: 0 });
    expect(ids(episode)).toBe("c0 a1 b2");
    expect(starts(episode)).toEqual([0, 4, 6]);

    episode = episodeReducer(episode, { type: "move-scene", id: "c", offset: 1 });
    expect(ids(episode)).toBe("a0 c1 b2");
    expect(starts(episode)).toEqual([0, 2, 6]);

    episode = episodeReducer(episode, {
      type: "insert-scene",
      scene: scene("n", 0, { durationInSeconds: 1 }),
      index: 1,
    });
    expect(ids(episode)).toBe("a0 n1 c2 b3");
    expect(starts(episode)).toEqual([0, 2, 3, 7]);

    episode = episodeReducer(episode, { type: "remove-scene", id: "c" });
    expect(ids(episode)).toBe("a0 n1 b2");
    expect(computeSceneTimeline(episode.scenes).totalSec).toBe(6);
  });

  it("reducer: ίδια θέση ή άγνωστη σκηνή δεν αλλάζουν τίποτα", () => {
    const episode = base();
    expect(episodeReducer(episode, { type: "move-scene-to", id: "a", index: 0 })).toBe(episode);
    expect(episodeReducer(episode, { type: "move-scene-to", id: "zz", index: 1 })).toBe(episode);
  });

  it("η αναδιάταξη δεν αγγίζει εικόνες, ήχο και κείμενα των σκηνών", () => {
    const episode = episodeReducer(base(), { type: "move-scene-to", id: "a", index: 2 });
    const a = episode.scenes.find((s) => s.id === "a")!;
    const b = episode.scenes.find((s) => s.id === "b")!;
    expect(a.imageUrl).toBe("/assets/a.png");
    expect(b.audioUrl).toBe("/audio/b.mp3");
    expect(a.order).toBe(2);
  });
});

// --- UI

describe("<SceneTimeline />", () => {
  const voice = BUILT_IN_VOICES[0];
  const other = BUILT_IN_VOICES[1];
  const episode: Episode = {
    id: "ep-ui",
    title: "UI",
    presetId: PRESET.id,
    voiceId: voice.id,
    scenes: [
      scene("ready", 0, {
        title: "Αρχή",
        narrationText: "Καλησπέρα",
        imageUrl: "/assets/ready.png",
        audioUrl: "/audio/ready.mp3",
        audioMeta: { durationInSeconds: 6, sourceText: "Καλησπέρα", provider: "elevenlabs", voiceId: voice.id },
        durationInSeconds: 6,
      }),
      scene("stale", 1, {
        narrationText: "Νέο κείμενο",
        audioUrl: "/audio/stale.mp3",
        audioMeta: { durationInSeconds: 3, sourceText: "Παλιό", provider: "elevenlabs", voiceId: voice.id },
        durationInSeconds: 3,
      }),
      scene("voice", 2, {
        narrationText: "Φωνή",
        audioUrl: "/audio/voice.mp3",
        audioMeta: { durationInSeconds: 2, sourceText: "Φωνή", provider: "elevenlabs", voiceId: other.id },
        durationInSeconds: 2,
      }),
      scene("missing", 3, { narrationText: TEN_WORDS, voiceId: other.id }),
      scene("silent", 4, { durationInSeconds: 1 }),
    ],
  };
  const render = (props: Partial<Parameters<typeof SceneTimeline>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(SceneTimeline, {
        episode,
        preset: PRESET,
        rules: NO_RULES,
        voices: BUILT_IN_VOICES,
        selectedId: "ready",
        onEdit: () => undefined,
        onInsertAfter: () => undefined,
        onRemove: () => undefined,
        dispatch: () => undefined,
        ...props,
      }),
    );

  it("κατάσταση ήχου ανά σκηνή: έτοιμος, ενημέρωση, άλλη φωνή, λείπει, χωρίς κείμενο", () => {
    expect(episode.scenes.map((s) => getTimelineAudioState(s, episode, PRESET, NO_RULES))).toEqual([
      "ready",
      "stale",
      "other-voice",
      "missing",
      "silent",
    ]);
  });

  it("κάθε σκηνή με χρονικό παράθυρο, διάρκεια, εικόνα, ήχο και φωνή", () => {
    const html = render();
    expect([...html.matchAll(/data-timeline-scene="([^"]+)"/g)].map((m) => m[1])).toEqual([
      "ready",
      "stale",
      "voice",
      "missing",
      "silent",
    ]);
    expect(html).toContain("00:00 – 00:06");
    expect(html).toContain("00:06 – 00:09");
    expect(html).toContain("00:11 – 00:15");
    expect(html).toContain("≈4″");
    expect(html).toContain("Εικόνα ✓");
    expect(html).toContain("Χωρίς εικόνα");
    expect(html).toContain('data-audio-state="ready"');
    expect(html).toContain("Χρειάζεται ενημέρωση");
    expect(html).toContain("Άλλη φωνή");
    expect(html).toContain("Λείπει ήχος");
    expect(html).toContain(voice.name);
    expect(html).toContain(`${other.name} (σκηνής)`);
    expect(html).toContain("Regenerate φωνής");
    // Σύνολο κατά προσέγγιση, αφού μία σκηνή είναι εκτίμηση.
    expect(html).toMatch(/data-timeline-total[^>]*>5 σκηνές · ≈00:16/);
  });

  it("η επιλεγμένη σκηνή είναι σημειωμένη· η πρώτη δεν πάει πιο νωρίς", () => {
    const html = render();
    expect(html).toMatch(/aria-current="true"[^>]*aria-label="Σκηνή 1: Αρχή, 00:00 – 00:06\. Επεξεργασία"/);
    expect(html).toMatch(/aria-label="Μετακίνηση της επιλεγμένης σκηνής νωρίτερα"[^>]*disabled=""/);
    expect(html).not.toMatch(/aria-label="Μετακίνηση της επιλεγμένης σκηνής αργότερα"[^>]*disabled=""/);
    expect(html).toContain("Σκηνή μετά");
  });

  it("ολοκληρωμένο έργο που άλλαξε: ένδειξη για νέο Export", () => {
    expect(render()).not.toContain("data-needs-rerender");
    const html = render({ needsRerender: true, onOpenExport: () => undefined });
    expect(html).toContain("data-needs-rerender");
    expect(html).toContain("Νέο Export");
  });

  it("άδειο επεισόδιο: μήνυμα", () => {
    expect(render({ episode: { ...episode, scenes: [] }, selectedId: null })).toContain(
      "Κενό timeline",
    );
  });
});

describe("UI Φακέλου Έργου", () => {
  it("<ProjectFolderPanel />: λήψη .zip και αποθήκευση στον δίσκο", () => {
    const html = renderToStaticMarkup(
      createElement(ProjectFolderPanel, { episodeId: "ep-x", beforeExport: async () => undefined }),
    );
    expect(html).toContain("Export Φακέλου Έργου");
    expect(html).toContain("Λήψη φακέλου (.zip)");
    expect(html).toContain("Αποθήκευση στον δίσκο");
    expect(html).toContain("project.json");
  });

  it("filesWithPaths: σχετική διαδρομή από τον φάκελο, χωρίς .DS_Store", () => {
    const withPath = (name: string, relative: string) => {
      const f = new File(["x"], name);
      Object.defineProperty(f, "webkitRelativePath", { value: relative });
      return f;
    };
    const files = filesWithPaths([
      withPath("project.json", "ep/project.json"),
      withPath(".DS_Store", "ep/.DS_Store"),
      new File(["z"], "ep.zip"),
    ]);
    expect(files.map((f) => f.path)).toEqual(["ep/project.json", "ep.zip"]);
  });
});

// --- Server: επεξεργασία ολοκληρωμένου έργου, Export και Εισαγωγή

/** Ένα ολοκληρωμένο επεισόδιο με εικόνες, ήχο, μουσική, thumbnail και MP4 στον δίσκο. */
async function finishedEpisode(id: string, presetId = PRESET.id): Promise<Episode> {
  const dictionary = await rules();
  await copyFixture("thumb-640x360.jpg", `assets/${id}-s1.jpg`);
  await copyFixture("thumb-640x360.jpg", `assets/${id}-s2.jpg`);
  await copyFixture("short.mp3", `audio/${id}-s1.mp3`);
  await copyFixture("short.mp3", `audio/${id}-s2.mp3`);
  await copyFixture("short.mp3", `music/${id}-music.mp3`);
  await copyFixture("thumb-1280x720.jpg", `assets/thumbnail-${id}.jpg`);
  await copyFixture("video-only.mp4", `exports/${id}.mp4`);
  const withAudio = (sceneId: string, order: number, text: string, patch: Partial<Scene> = {}) => {
    const draft = scene(`${id}-${sceneId}`, order, {
      title: `Τίτλος ${sceneId}`,
      narrationText: text,
      imagePrompt: `prompt ${sceneId}`,
      imageUrl: `/assets/${id}-${sceneId}.jpg?v=1`,
      audioUrl: `/audio/${id}-${sceneId}.mp3?v=1`,
      durationInSeconds: 1.2,
      ...patch,
    });
    draft.audioMeta = {
      durationInSeconds: 1.2,
      sourceText: getTtsInput(draft, dictionary),
      provider: "elevenlabs",
      voiceId: draft.voiceId ?? BUILT_IN_VOICES[0].id,
    };
    return draft;
  };
  const content: Episode = {
    id,
    title: "Ο μύθος του Ικάρου",
    presetId,
    voiceId: BUILT_IN_VOICES[0].id,
    cardThemeOverride: "paper-parchment",
    subtitleStyleOverride: "paper-note-top",
    scenes: [
      withAudio("s1", 0, "Ο Δαίδαλος έφτιαξε φτερά.", {
        overlayCard: { type: "title-card", heading: "Ίκαρος", subheading: "Κρήτη" },
      }),
      withAudio("s2", 1, "Ο Ίκαρος πέταξε ψηλά.", {
        voiceId: BUILT_IN_VOICES[1].id,
        overlayCard: { type: "end-screen-cta", heading: "Εγγραφή" },
      }),
    ],
    backgroundMusic: {
      url: `/music/${id}-music.mp3?v=1`,
      name: "Θάλασσα",
      volume: 0.3,
      duckingVolume: 0.1,
      loop: true,
    },
    seo: { youtubeTitles: ["Ίκαρος"], description: "Περιγραφή", tags: ["μύθος"], thumbnailPrompt: "sky" },
  };
  await createEpisode(content);
  const { setEpisodeThumbnail } = await import("@/server/episodes-store");
  await setEpisodeThumbnail(id, `/assets/thumbnail-${id}.jpg?v=1`);
  await markEpisodeExported(content, `/exports/${id}.mp4?v=1`);
  const stored = await requireEpisode(id);
  expect(stored.status).toBe("exported");
  return stored;
}

async function put(episode: Episode) {
  const response = await PUT(
    localRequest(`/api/projects/${episode.id}`, { method: "PUT", json: { episode } }),
    context(episode.id),
  );
  return (await response.json()) as { episode: Episode };
}

describe("Επεξεργασία ολοκληρωμένου έργου", () => {
  it("αλλαγή σειράς και κειμένου σε Exported επεισόδιο: τα υπόλοιπα assets μένουν, το MP4 μένει ως το νέο Export", async () => {
    const stored = await finishedEpisode("ep-edit01");
    const [first, second] = stored.scenes;

    // Από το Timeline: η 2η σκηνή πάει πρώτη και αλλάζει το κείμενο της 1ης.
    let edited = episodeReducer(stored, { type: "move-scene-to", id: second.id, index: 0 });
    edited = episodeReducer(edited, {
      type: "edit-scene",
      id: first.id,
      patch: { narrationText: "Ο Δαίδαλος έφτιαξε φτερά από κερί." },
    });
    const saved = (await put(edited)).episode;

    expect(saved.scenes.map((s) => s.id)).toEqual([second.id, first.id]);
    expect(saved.status).toBe("draft");
    expect(saved.exportedVideoUrl).toBe(stored.exportedVideoUrl);
    expect(saved.thumbnailUrl).toBe(stored.thumbnailUrl);
    // Τίποτα άλλο δεν χάθηκε: εικόνες, ήχος, μουσική, κάρτες, φωνές.
    for (const original of stored.scenes) {
      const now = saved.scenes.find((s) => s.id === original.id)!;
      expect(now.imageUrl).toBe(original.imageUrl);
      expect(now.audioUrl).toBe(original.audioUrl);
      expect(now.overlayCard).toEqual(original.overlayCard);
      expect(now.voiceId).toBe(original.voiceId);
    }
    expect(saved.backgroundMusic).toEqual(stored.backgroundMusic);
    expect(saved.cardThemeOverride).toBe("paper-parchment");
    for (const relative of [
      "assets/ep-edit01-s1.jpg",
      "audio/ep-edit01-s1.mp3",
      "audio/ep-edit01-s2.mp3",
      "exports/ep-edit01.mp4",
    ]) {
      expect(await exists(file("public", relative)), relative).toBe(true);
    }

    // Νέο render του ενημερωμένου περιεχομένου: ξανά Exported.
    await markEpisodeExported(saved, `/exports/ep-edit01.mp4?v=2`);
    expect((await requireEpisode("ep-edit01")).status).toBe("exported");
  });

  it("νέος ήχος σε μία σκηνή δεν αγγίζει τον ήχο των άλλων", async () => {
    const stored = await finishedEpisode("ep-edit02");
    const [first, second] = stored.scenes;
    const next = episodeReducer(stored, {
      type: "audio-generated",
      id: first.id,
      audio: { audioUrl: `/audio/${first.id}.mp3?v=9`, durationInSeconds: 2.5, provider: "elevenlabs" },
      sourceText: first.narrationText,
      voiceId: BUILT_IN_VOICES[2].id,
    });
    expect(next.scenes[0].audioUrl).toBe(`/audio/${first.id}.mp3?v=9`);
    expect(next.scenes[1]).toBe(second);
  });
});

describe("Export Φακέλου Έργου", () => {
  it("project.json: schema version, κανάλι (cardTheme, outro), φωνές, timeline και σχετικές διαδρομές", async () => {
    await finishedEpisode("ep-pack01", "myths-and-truths-9-16");
    const pack = await collectProjectPackage("ep-pack01");
    const { manifest } = pack;
    expect(pack.folderName).toBe("ο-μύθος-του-ικάρου-ep-pack01");
    expect(manifest.format).toBe(PROJECT_FORMAT);
    expect(manifest.schemaVersion).toBe(PROJECT_SCHEMA_VERSION);
    expect(manifest.status).toBe("exported");
    expect(manifest.channel.id).toBe("myths-and-truths-9-16");
    expect(manifest.channel.cardTheme).toBe("paper-parchment");
    expect(manifest.channel.outroConfig).toBeDefined();
    expect(manifest.episode.cardThemeOverride).toBe("paper-parchment");
    expect(manifest.episode.subtitleStyleOverride).toBe("paper-note-top");
    expect(manifest.voice).toEqual({
      episodeVoiceId: BUILT_IN_VOICES[0].id,
      sceneVoiceIds: { "ep-pack01-s2": BUILT_IN_VOICES[1].id },
    });
    expect(manifest.timeline.scenes.map((t) => [t.sceneId, t.startSec, t.endSec])).toEqual([
      ["ep-pack01-s1", 0, 1.2],
      ["ep-pack01-s2", 1.2, 2.4],
    ]);
    const [s1, s2] = manifest.episode.scenes;
    expect([s1.imageUrl, s1.audioUrl, s2.imageUrl, s2.audioUrl]).toEqual([
      "assets/images/scene-01.jpg",
      "assets/audio/scene-01.mp3",
      "assets/images/scene-02.jpg",
      "assets/audio/scene-02.mp3",
    ]);
    expect(s1.imagePrompt).toBe("prompt s1");
    expect(s1.overlayCard).toEqual({ type: "title-card", heading: "Ίκαρος", subheading: "Κρήτη" });
    expect(manifest.episode.backgroundMusic?.url).toBe("assets/music/background.mp3");
    expect(manifest.episode.thumbnailUrl).toBe("assets/thumbnail.jpg");
    expect(manifest.episode.exportedVideoUrl).toBe(`exports/${pack.folderName}.mp4`);
    expect(manifest.episode).not.toHaveProperty("exportFingerprint");
    expect(manifest.files.map((f) => f.path).sort()).toEqual(
      [
        "assets/images/scene-01.jpg",
        "assets/images/scene-02.jpg",
        "assets/audio/scene-01.mp3",
        "assets/audio/scene-02.mp3",
        "assets/music/background.mp3",
        "assets/thumbnail.jpg",
        `exports/${pack.folderName}.mp4`,
      ].sort(),
    );
    expect(manifest.missing).toEqual([]);
    // Το επεισόδιο της βιβλιοθήκης δεν άλλαξε.
    expect((await requireEpisode("ep-pack01")).scenes[0].imageUrl).toBe("/assets/ep-pack01-s1.jpg?v=1");
  });

  it("αρχείο που λείπει από τον δίσκο: καταγράφεται στο missing και δεν μπαίνει στον φάκελο", async () => {
    const id = "ep-pack02";
    await createEpisode({
      id,
      title: "",
      presetId: PRESET.id,
      scenes: [scene(`${id}-x`, 0, { narrationText: "x", imageUrl: `/assets/${id}-gone.png` })],
    });
    const { manifest, folderName } = await collectProjectPackage(id);
    expect(folderName).toBe(id);
    expect(manifest.missing).toEqual([`/assets/${id}-gone.png`]);
    expect(manifest.episode.scenes[0].imageUrl).toBe("");
    expect(manifest.files).toEqual([]);
  });

  it("GET: .zip με project.json, assets/ και exports/ μέσα σε έναν φάκελο", async () => {
    await finishedEpisode("ep-zip01");
    const response = await packageGET(localRequest("/api/projects/ep-zip01/package"), context("ep-zip01"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/zip");
    expect(response.headers.get("content-disposition")).toContain(
      `filename*=UTF-8''${encodeURIComponent("ο-μύθος-του-ικάρου-ep-zip01.zip")}`,
    );
    const entries = readZip(new Uint8Array(await response.arrayBuffer()));
    const folder = "ο-μύθος-του-ικάρου-ep-zip01";
    expect([...entries.keys()]).toContain(`${folder}/project.json`);
    expect([...entries.keys()]).toContain(`${folder}/assets/images/scene-01.jpg`);
    expect([...entries.keys()]).toContain(`${folder}/exports/${folder}.mp4`);
    expect(Buffer.from(entries.get(`${folder}/assets/audio/scene-02.mp3`)!)).toEqual(
      await readFile(path.join(FIXTURES, "short.mp3")),
    );
  });

  it("POST: γράφει τον φάκελο στο project-folders/· ένα νέο export τον αντικαθιστά", async () => {
    await finishedEpisode("ep-dir01");
    const response = await packagePOST(
      localRequest("/api/projects/ep-dir01/package", { method: "POST" }),
      context("ep-dir01"),
    );
    expect(response.status).toBe(201);
    const body = (await response.json()) as { folder: string; fileCount: number; missing: string[] };
    expect(body.folder).toBe(file("project-folders", "ο-μύθος-του-ικάρου-ep-dir01"));
    expect(body.fileCount).toBe(8);
    expect((await readdir(path.join(body.folder, "assets", "images"))).sort()).toEqual([
      "scene-01.jpg",
      "scene-02.jpg",
    ]);
    const manifest = JSON.parse(await readFile(path.join(body.folder, "project.json"), "utf8")) as ProjectManifest;
    expect(manifest.episode.id).toBe("ep-dir01");

    await writeFile(path.join(body.folder, "stale.txt"), "παλιό");
    await packagePOST(localRequest("/api/projects/ep-dir01/package", { method: "POST" }), context("ep-dir01"));
    expect(await exists(path.join(body.folder, "stale.txt"))).toBe(false);
    expect(await exists(path.join(body.folder, "project.json"))).toBe(true);
  });

  it("άγνωστο ή μη έγκυρο id: 404 / 400", async () => {
    expect((await packageGET(localRequest("/api/projects/ep-none/package"), context("ep-none"))).status).toBe(404);
    expect((await packageGET(localRequest("/api/projects/../package"), context(".."))).status).toBe(400);
  });

  it.each(foreignRequests("/api/projects/ep-zip01/package"))("%s: 403", async (_label, request) => {
    expect((await packageGET(request(), context("ep-zip01"))).status).toBe(403);
    expect((await packagePOST(request(), context("ep-zip01"))).status).toBe(403);
  });
});

// --- Εισαγωγή

async function zipOf(id: string): Promise<Uint8Array> {
  const response = await packageGET(localRequest(`/api/projects/${id}/package`), context(id));
  return new Uint8Array(await response.arrayBuffer());
}

async function importForm(form: FormData) {
  const response = await importPOST(localRequest("/api/projects/import", { method: "POST", body: form }));
  return {
    status: response.status,
    body: (await response.json()) as { episode: Episode; notes: string[]; error?: string },
  };
}

function zipForm(data: Uint8Array, name = "project.zip"): FormData {
  const form = new FormData();
  form.append("file", new File([data as Uint8Array<ArrayBuffer>], name));
  return form;
}

describe("Άνοιγμα / Εισαγωγή Φακέλου Έργου", () => {
  it(".zip: νέο επεισόδιο με νέα ids, ίδιο περιεχόμενο, δικά του αρχεία και το MP4 ως Exported", async () => {
    const original = await finishedEpisode("ep-imp01");
    const { status, body } = await importForm(zipForm(await zipOf("ep-imp01")));
    expect(status).toBe(201);
    const imported = body.episode;

    expect(imported.id).not.toBe(original.id);
    expect(imported.title).toBe(original.title);
    expect(imported.presetId).toBe(original.presetId);
    expect(imported.voiceId).toBe(original.voiceId);
    expect(imported.cardThemeOverride).toBe("paper-parchment");
    expect(imported.seo).toEqual(original.seo);
    expect(imported.scenes.map((s) => s.narrationText)).toEqual(original.scenes.map((s) => s.narrationText));
    expect(imported.scenes.map((s) => s.overlayCard)).toEqual(original.scenes.map((s) => s.overlayCard));
    expect(imported.scenes.map((s) => s.voiceId)).toEqual(original.scenes.map((s) => s.voiceId));
    expect(imported.scenes.map((s) => s.audioMeta)).toEqual(original.scenes.map((s) => s.audioMeta));
    for (const [index, s] of imported.scenes.entries()) {
      expect(s.id).not.toBe(original.scenes[index].id);
      expect(s.imageUrl).toMatch(new RegExp(`^/assets/${s.id}\\.jpg\\?v=\\d+$`));
      expect(s.audioUrl).toMatch(new RegExp(`^/audio/${s.id}\\.mp3\\?v=\\d+$`));
      expect(await readFile(file("public", s.audioUrl!.split("?")[0]))).toEqual(
        await readFile(path.join(FIXTURES, "short.mp3")),
      );
    }
    expect(imported.backgroundMusic?.name).toBe("Θάλασσα");
    expect(imported.backgroundMusic?.url).toMatch(/^\/music\/[a-f0-9-]+\.mp3\?v=\d+$/);
    expect(imported.thumbnailUrl).toMatch(new RegExp(`^/assets/thumbnail-${imported.id}\\.jpg`));
    expect(imported.exportedVideoUrl).toMatch(new RegExp(`^/exports/${imported.id}\\.mp4`));
    // Το MP4 αντιστοιχεί στο περιεχόμενο, όπως ήταν στο export.
    expect(imported.status).toBe("exported");
    expect(body.notes).toEqual([]);

    // Το αρχικό επεισόδιο δεν άλλαξε.
    expect(await requireEpisode(original.id)).toEqual(original);
  });

  it("ο ίδιος φάκελος δύο φορές: δύο ανεξάρτητα επεισόδια, χωρίς να αντικατασταθεί κανένα αρχείο", async () => {
    await finishedEpisode("ep-imp02");
    const data = await zipOf("ep-imp02");
    const first = (await importForm(zipForm(data))).body.episode;
    const second = (await importForm(zipForm(data))).body.episode;
    expect(first.id).not.toBe(second.id);
    expect(first.scenes[0].audioUrl).not.toBe(second.scenes[0].audioUrl);
    expect(await readEpisode(first.id)).not.toBeNull();
  });

  it("φάκελος από τον browser (αρχεία με σχετική διαδρομή) και επεξεργασία μετά την εισαγωγή", async () => {
    await finishedEpisode("ep-imp03");
    const form = new FormData();
    for (const [name, data] of readZip(await zipOf("ep-imp03"))) {
      form.append("path", name);
      form.append("file", new File([data as Uint8Array<ArrayBuffer>], path.basename(name)));
    }
    const { status, body } = await importForm(form);
    expect(status).toBe(201);
    expect(body.episode.scenes).toHaveLength(2);

    // Συνεχίζεις από εκεί που το άφησες: αλλαγή σειράς και αποθήκευση.
    const moved = episodeReducer(body.episode, {
      type: "move-scene-to",
      id: body.episode.scenes[1].id,
      index: 0,
    });
    const saved = (await put(moved)).episode;
    expect(saved.scenes.map((s) => s.id)).toEqual([body.episode.scenes[1].id, body.episode.scenes[0].id]);
    expect(saved.status).toBe("audio-ready");
    expect(saved.exportedVideoUrl).toBe(body.episode.exportedVideoUrl);
  });

  it("κανάλι που δεν υπάρχει στο Studio: προστίθεται από τον φάκελο, με cardTheme, outro και λογότυπο", async () => {
    const custom = buildCustomPreset("custom-travel01", {
      name: "Ταξίδια",
      description: "",
      aspectRatio: "16:9",
      theme: { primaryColor: "#FFFFFF", accentColor: "#FFAA00", backgroundColor: "#101010", fontFamily: "Manrope" },
      defaultMotion: "zoom-in",
      placeholderMotif: "grid",
      midjourneyStyleSuffix: "",
      scriptPersona: "",
      musicMoodTag: "",
      defaultVoiceId: undefined,
      cardTheme: "clean-light",
      outroConfig: { enabledByDefault: true, title: "Τα λέμε!" },
      logoUrl: "/assets/logo-0123456789abcdef.png",
    });
    await mkdir(file("public", "assets"), { recursive: true });
    const png = Buffer.from(
      "89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
        "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082",
      "hex",
    );
    await writeFile(file("public", "assets", "logo-0123456789abcdef.png"), png);
    await customPresetsStore.update(({ presets }) => ({ data: { presets: [...presets, custom] }, result: null }));
    await finishedEpisode("ep-imp04", custom.id);
    const data = await zipOf("ep-imp04");

    // Σε «άλλο υπολογιστή»: το κανάλι δεν υπάρχει.
    await customPresetsStore.update(({ presets }) => ({
      data: { presets: presets.filter((p) => p.id !== custom.id) },
      result: null,
    }));
    const { body } = await importForm(zipForm(data));
    expect(body.episode.presetId).toBe(custom.id);
    expect(body.notes).toContain("Το κανάλι «Ταξίδια» προστέθηκε στα κανάλια σου.");
    const restored = (await customPresetsStore.read()).presets.find((p) => p.id === custom.id)!;
    expect(restored.cardTheme).toBe("clean-light");
    expect(restored.outroConfig).toEqual({ enabledByDefault: true, title: "Τα λέμε!" });
    expect(restored.logoUrl).toMatch(/^\/assets\/logo-[a-f0-9]{16}\.png\?v=\d+$/);
    expect(await readFile(file("public", restored.logoUrl!.split("?")[0]))).toEqual(png);

    // Δεύτερη εισαγωγή: το κανάλι υπάρχει πια, δεν προστίθεται ξανά.
    const again = await importForm(zipForm(data));
    expect(again.body.notes).toEqual([]);
    expect((await customPresetsStore.read()).presets.filter((p) => p.id === custom.id)).toHaveLength(1);
  });

  it("άγνωστο έτοιμο κανάλι: ανοίγει στο προεπιλεγμένο, με μήνυμα", async () => {
    const manifest = {
      format: PROJECT_FORMAT,
      schemaVersion: 1,
      episode: { id: "x", title: "Χωρίς κανάλι", presetId: "unknown-channel", scenes: [scene("x1", 0, { narrationText: "Γεια" })] },
    };
    const form = zipForm(createZip([{ name: "project.json", data: new TextEncoder().encode(JSON.stringify(manifest)) }]));
    const { status, body } = await importForm(form);
    expect(status).toBe(201);
    expect(body.episode.presetId).toBe("history-16-9");
    expect(body.notes[0]).toContain("δεν υπάρχει σε αυτό το Studio");
  });

  it("MP4 από παλιότερη εκδοχή: μπαίνει, αλλά το επεισόδιο θέλει νέο Export", async () => {
    const stored = await finishedEpisode("ep-imp05");
    await put({ ...stored, scenes: [{ ...stored.scenes[0], narrationText: "Άλλαξε" }, stored.scenes[1]] });
    const { body } = await importForm(zipForm(await zipOf("ep-imp05")));
    expect(body.episode.exportedVideoUrl).toMatch(/^\/exports\//);
    expect(body.episode.status).not.toBe("exported");
    expect(body.notes.join(" ")).toContain("κάνε ξανά Export");
  });

  it("χαλασμένα ή ελλιπή αρχεία παραλείπονται, χωρίς να σταματήσει η εισαγωγή", async () => {
    await finishedEpisode("ep-imp06");
    const entries = readZip(await zipOf("ep-imp06"));
    const folder = "ο-μύθος-του-ικάρου-ep-imp06";
    entries.set(`${folder}/assets/images/scene-01.jpg`, new TextEncoder().encode("όχι εικόνα"));
    entries.delete(`${folder}/assets/audio/scene-02.mp3`);
    const { status, body } = await importForm(
      zipForm(createZip([...entries].map(([name, data]) => ({ name, data })))),
    );
    expect(status).toBe(201);
    expect(body.episode.scenes[0].imageUrl).toBe("");
    expect(body.episode.scenes[1].audioUrl).toBeUndefined();
    expect(body.episode.scenes[1].audioMeta).toBeUndefined();
    expect(body.episode.scenes[1].imageUrl).toMatch(/^\/assets\//);
    expect(body.notes.join(" ")).toMatch(/1 αρχείο δεν υπήρχε στον φάκελο.*1 αρχείο δεν ήταν έγκυρη εικόνα/);
  });

  it.each([
    ["χωρίς project.json", [{ name: "ep/readme.txt", data: "γεια" }], 422, "Δεν βρέθηκε project.json"],
    ["άλλο JSON", [{ name: "project.json", data: '{"hello":1}' }], 422, "Δεν είναι project.json του VideoFactory"],
    ["χαλασμένο JSON", [{ name: "project.json", data: "{" }], 422, "δεν είναι έγκυρο JSON"],
    [
      "νεότερη έκδοση",
      [{ name: "p/project.json", data: JSON.stringify({ format: PROJECT_FORMAT, schemaVersion: 99, episode: { presetId: "history-16-9", scenes: [] } }) }],
      422,
      "νεότερη έκδοση",
    ],
  ])("%s: %i", async (_label, files, status, message) => {
    const zip = createZip(files.map((f) => ({ name: f.name, data: new TextEncoder().encode(f.data) })));
    const result = await importForm(zipForm(zip));
    expect(result.status).toBe(status);
    expect(result.body.error).toContain(message);
  });

  it("μη έγκυρο επεισόδιο στο project.json: 422, χωρίς να γραφτεί αρχείο", async () => {
    const manifest = {
      format: PROJECT_FORMAT,
      schemaVersion: 1,
      episode: { presetId: "history-16-9", scenes: [{ id: "a", narrationText: 5 }] },
    };
    const before = await readdir(file("data", "episodes"));
    const result = await importForm(
      zipForm(createZip([{ name: "project.json", data: new TextEncoder().encode(JSON.stringify(manifest)) }])),
    );
    expect(result.status).toBe(422);
    expect(await readdir(file("data", "episodes"))).toEqual(before);
  });

  it("όχι zip, κενό αίτημα, ξένη σελίδα", async () => {
    expect((await importForm(zipForm(new TextEncoder().encode("όχι zip")))).status).toBe(415);
    expect((await importForm(new FormData())).status).toBe(400);
    for (const [, request] of foreignRequests("/api/projects/import", { method: "POST", body: new FormData() })) {
      expect((await importPOST(request())).status).toBe(403);
    }
  });
});

describe("Βοηθητικά Φακέλου Έργου", () => {
  it("όνομα φακέλου από τον τίτλο", () => {
    expect(projectFolderName({ id: "ep-1", title: "Ο Μύθος: του Ικάρου!" })).toBe("ο-μύθος-του-ικάρου-ep-1");
    expect(projectFolderName({ id: "ep-1", title: "  ../  " })).toBe("ep-1");
  });

  it("διαδρομές σχετικές με το project.json, με ή χωρίς εξωτερικό φάκελο", () => {
    const files = new Map([
      ["outer/ep/project.json", 1],
      ["outer/ep/assets/images/scene-01.png", 2],
      ["outer\\ep\\assets\\audio\\scene-01.mp3", 3],
      ["other.txt", 4],
    ]);
    expect([...relativizePackageFiles(files)]).toEqual([
      ["project.json", 1],
      ["assets/images/scene-01.png", 2],
      ["assets/audio/scene-01.mp3", 3],
    ]);
    expect(() => relativizePackageFiles(new Map([["a.txt", 1]]))).toThrow(/project\.json/);
  });

  it("parseProjectManifest: μορφή και έκδοση", () => {
    expect(() => parseProjectManifest({ format: "other" })).toThrow(/VideoFactory/);
    expect(
      parseProjectManifest({ format: PROJECT_FORMAT, schemaVersion: 1, episode: { presetId: "x", scenes: [] } })
        .schemaVersion,
    ).toBe(1);
  });

  it("zip: ό,τι γράφεται διαβάζεται ίδιο (και με deflate)", async () => {
    const { deflateRawSync } = await import("node:zlib");
    const data = new TextEncoder().encode("Καλημέρα ".repeat(200));
    const zip = createZip([
      { name: "ένα/project.json", data },
      { name: "ένα/κενό.txt", data: new Uint8Array() },
    ]);
    const entries = readZip(zip);
    expect(Buffer.from(entries.get("ένα/project.json")!)).toEqual(Buffer.from(data));
    expect(entries.get("ένα/κενό.txt")).toHaveLength(0);

    // Χειροποίητο deflate entry (όπως το φτιάχνουν Finder/Windows).
    const deflated = deflateRawSync(data);
    const stored = createZip([{ name: "a.txt", data }]);
    const view = new DataView(stored.buffer);
    const nameLength = 5;
    const local = new Uint8Array(stored.subarray(0, 30 + nameLength));
    const localView = new DataView(local.buffer);
    localView.setUint16(8, 8, true);
    localView.setUint32(18, deflated.length, true);
    const centralStart = view.getUint32(stored.length - 22 + 16, true);
    const central = new Uint8Array(stored.subarray(centralStart, stored.length - 22));
    const centralView = new DataView(central.buffer);
    centralView.setUint16(10, 8, true);
    centralView.setUint32(20, deflated.length, true);
    const end = new Uint8Array(stored.subarray(stored.length - 22));
    new DataView(end.buffer).setUint32(16, local.length + deflated.length, true);
    const handmade = Buffer.concat([local, deflated, central, end]);
    expect(Buffer.from(readZip(new Uint8Array(handmade)).get("a.txt")!)).toEqual(Buffer.from(data));
  });

  it("zip: αλλοιωμένα δεδομένα απορρίπτονται", () => {
    const zip = createZip([{ name: "a.txt", data: new TextEncoder().encode("hello") }]);
    zip[30 + 5] ^= 0xff;
    expect(() => readZip(zip)).toThrow(/έγκυρο/);
  });
});
