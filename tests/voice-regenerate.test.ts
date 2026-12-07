import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as audioPOST } from "@/app/api/scenes/audio/route";
import { GET as voicesGET } from "@/app/api/voices/route";
import { NarrationVoicePanel } from "@/components/studio/NarrationVoicePanel";
import { SceneAudioField } from "@/components/studio/SceneAudioField";
import { VoiceSelect } from "@/components/studio/VoiceSelect";
import { PronunciationProvider } from "@/hooks/usePronunciations";
import type { GeneratedAudio } from "@/lib/api-client";
import { episodeSchema } from "@/lib/episode-schema";
import { episodeReducer } from "@/lib/episode-reducer";
import { presetInputSchema } from "@/lib/preset-schema";
import {
  getBatchAudioQueue,
  getSceneAudioRequest,
  getScenesNeedingAudio,
} from "@/lib/scene";
import {
  BUILT_IN_VOICES,
  describeVoice,
  groupVoices,
  isRecordedWithOtherVoice,
  resolveVoice,
  VOICE_ID_PATTERN,
  voicesFromElevenLabs,
} from "@/lib/voices";
import { getPreset } from "@/presets";
import { clearVoiceCache } from "@/server/tts/voices";
import type { ChannelPreset, Episode, Scene } from "@/types/episode";
import type { PronunciationRule } from "@/types/pronunciation";
import {
  FIXTURES,
  foreignRequests,
  localRequest,
  setupTempProject,
  stubFetch,
} from "./helpers";

const project = setupTempProject();

const GEORGE = "JBFqnCBsd6RMkjVDRZzb";
const SARAH = "EXAVITQu4vr4xnSDxMaL";
const DANIEL = "onwK4e9ZLuTAKqWW03F9";

const RULES: PronunciationRule[] = [
  { id: "r1", term: "γρ.", spokenForm: "γραμμάρια", caseSensitive: false, wholeWord: true },
  { id: "r2", term: "°C", spokenForm: "βαθμούς Κελσίου", caseSensitive: true, wholeWord: true },
];

const history = getPreset("history-16-9");
const withVoice = (voiceId?: string): ChannelPreset => ({ ...history, defaultVoiceId: voiceId });

function scene(id: string, extra: Partial<Scene> = {}): Scene {
  return {
    id,
    order: 0,
    title: `Σκηνή ${id}`,
    narrationText: "Ψήνουμε στους 180°C με 500 γρ. αλεύρι.",
    ttsText: "",
    imageUrl: `/assets/${id}.jpg`,
    imagePrompt: `prompt ${id}`,
    overlayCard: { type: "step-badge", heading: "Βήμα 1: Ζυμώνουμε", subheading: "180°C" },
    motionType: "zoom-in",
    durationInSeconds: 5,
    ...extra,
  };
}

function episode(scenes: Scene[], extra: Partial<Episode> = {}): Episode {
  return {
    id: "ep1",
    title: "Επεισόδιο",
    presetId: "history-16-9",
    scenes: scenes.map((item, order) => ({ ...item, order })),
    ...extra,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  clearVoiceCache();
});

// --- Ιεραρχία φωνής

describe("ιεραρχία φωνής: σκηνή > επεισόδιο > κανάλι > default", () => {
  it.each([
    ["σκηνή", { voiceId: SARAH }, { voiceId: GEORGE }, DANIEL, SARAH, "scene"],
    ["επεισόδιο", {}, { voiceId: GEORGE }, DANIEL, GEORGE, "episode"],
    ["κανάλι", {}, {}, DANIEL, DANIEL, "preset"],
    ["default (ELEVENLABS_VOICE_ID)", {}, {}, undefined, undefined, "default"],
    ["κενά και whitespace = κληρονομιά", { voiceId: "  " }, { voiceId: "" }, DANIEL, DANIEL, "preset"],
  ] as const)("%s", (_label, sceneVoice, episodeVoice, presetVoice, expected, source) => {
    expect(
      resolveVoice({ scene: sceneVoice, episode: episodeVoice, preset: { defaultVoiceId: presetVoice } }),
    ).toEqual({ voiceId: expected, source });
  });

  it("χωρίς σκηνή: η φωνή του επεισοδίου (για την ένδειξη «Φωνή επεισοδίου»)", () => {
    expect(resolveVoice({ episode: { voiceId: GEORGE }, preset: { defaultVoiceId: DANIEL } }).voiceId).toBe(GEORGE);
    expect(resolveVoice({ preset: null }).source).toBe("default");
  });

  it("το αίτημα ήχου της σκηνής: Λεξικό Προφοράς + η φωνή που ισχύει", () => {
    const request = getSceneAudioRequest(
      scene("a", { voiceId: SARAH }),
      { voiceId: GEORGE },
      { defaultVoiceId: DANIEL },
      RULES,
    );
    expect(request).toEqual({
      text: "Ψήνουμε στους 180 βαθμούς Κελσίου με 500 γραμμάρια αλεύρι.",
      voiceId: SARAH,
    });
    expect(getSceneAudioRequest(scene("b"), {}, { defaultVoiceId: DANIEL }, RULES).voiceId).toBe(DANIEL);
  });
});

// --- Λίστα φωνών

describe("λίστα φωνών", () => {
  it("έτοιμες φωνές: έγκυρα και μοναδικά ids, ελληνικές περιγραφές, ανδρικές και γυναικείες", () => {
    const ids = BUILT_IN_VOICES.map((voice) => voice.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const voice of BUILT_IN_VOICES) {
      expect(voice.id).toMatch(VOICE_ID_PATTERN);
      expect(voice.id).toHaveLength(20);
      expect(voice.description).toMatch(/^(Ανδρική|Γυναικεία), /u);
    }
    expect(groupVoices(BUILT_IN_VOICES).map((group) => group.label)).toEqual([
      "Γυναικείες φωνές",
      "Ανδρικές φωνές",
    ]);
  });

  it("describeVoice: όνομα, προσαρμοσμένο ID ή .env", () => {
    expect(describeVoice(GEORGE)).toBe("George");
    expect(describeVoice("abcdefghijklmnopqrst")).toBe("Προσαρμοσμένο Voice ID (abcdefgh…)");
    expect(describeVoice(undefined)).toContain("ELEVENLABS_VOICE_ID");
  });

  it("φωνές του λογαριασμού ElevenLabs: premade με ελληνική περιγραφή, δικές σου, άκυρα ids έξω", () => {
    const voices = voicesFromElevenLabs({
      voices: [
        { voice_id: GEORGE, name: "George", category: "premade", labels: { gender: "male" } },
        { voice_id: "Clone12345678901234ab", name: "Η φωνή μου", category: "cloned", labels: { gender: "female", accent: "greek" } },
        { voice_id: "Gen1234567890123456cd", name: "Αφηγητής", category: "generated", labels: null },
        { voice_id: "../../etc", name: "κακό" },
        { voice_id: GEORGE, name: "διπλό" },
      ],
    });
    expect(voices.map((voice) => voice.id)).toEqual([GEORGE, "Clone12345678901234ab", "Gen1234567890123456cd"]);
    expect(voices[0]).toMatchObject({ name: "George", description: expect.stringContaining("Ανδρική"), source: "account" });
    expect(voices[1]).toMatchObject({ gender: "female", description: "Δική σου φωνή, greek" });
    expect(voices[2]).toMatchObject({ gender: "neutral", description: "Σχεδιασμένη φωνή" });
    expect(voicesFromElevenLabs({ nope: true })).toEqual([]);
  });
});

describe("«ηχογραφήθηκε με άλλη φωνή»", () => {
  const recorded = (voiceId: string | undefined, provider: "elevenlabs" | "placeholder" = "elevenlabs") =>
    scene("a", {
      audioUrl: "/audio/a.mp3?v=1",
      audioMeta: { durationInSeconds: 3, sourceText: "x", provider, ...(voiceId !== undefined ? { voiceId } : {}) },
    });

  it("ElevenLabs με άλλη φωνή: ναι· με την ίδια: όχι", () => {
    expect(isRecordedWithOtherVoice(recorded(GEORGE), { voiceId: SARAH, source: "episode" })).toBe(true);
    expect(isRecordedWithOtherVoice(recorded(GEORGE), { voiceId: GEORGE, source: "episode" })).toBe(false);
    // "" = ELEVENLABS_VOICE_ID.
    expect(isRecordedWithOtherVoice(recorded(""), { voiceId: undefined, source: "default" })).toBe(false);
    expect(isRecordedWithOtherVoice(recorded(""), { voiceId: SARAH, source: "episode" })).toBe(true);
  });

  it("δοκιμαστικός τόνος, ήχος χωρίς πληροφορία φωνής ή χωρίς ήχο: δεν κρίνεται", () => {
    const expected = { voiceId: SARAH, source: "episode" } as const;
    expect(isRecordedWithOtherVoice(recorded(GEORGE, "placeholder"), expected)).toBe(false);
    expect(isRecordedWithOtherVoice(recorded(undefined), expected)).toBe(false);
    expect(isRecordedWithOtherVoice(scene("b"), expected)).toBe(false);
  });

  it("η αλλαγή φωνής δεν αλλάζει την κατάσταση «ready» (preflight, βιβλιοθήκη)", () => {
    const item = { ...recorded(GEORGE), audioMeta: { durationInSeconds: 3, provider: "elevenlabs" as const, voiceId: GEORGE, sourceText: getSceneAudioRequest(scene("a"), {}, {}, RULES).text } };
    expect(getScenesNeedingAudio([item], RULES)).toEqual([]);
  });
});

// --- Schemas

describe("schemas", () => {
  it("επεισόδιο, σκηνή και audioMeta δέχονται voiceId· τα παλιά επεισόδια περνούν", () => {
    const parsed = episodeSchema.parse(
      episode([
        scene("a", {
          voiceId: SARAH,
          audioUrl: "/audio/a.mp3?v=123",
          audioMeta: { durationInSeconds: 2, sourceText: "x", provider: "elevenlabs", voiceId: "" },
        }),
        scene("b"),
      ], { voiceId: GEORGE }),
    );
    expect(parsed.voiceId).toBe(GEORGE);
    expect(parsed.scenes[0].voiceId).toBe(SARAH);
    expect(parsed.scenes[0].audioMeta?.voiceId).toBe("");
    expect(parsed.scenes[1].voiceId).toBeUndefined();
    expect(episodeSchema.safeParse(episode([scene("a")])).success).toBe(true);
  });

  it.each([
    ["επεισόδιο", episode([scene("a")], { voiceId: "../../x" })],
    ["σκηνή", episode([scene("a", { voiceId: "a b" })])],
    ["σκηνή (κενό)", episode([scene("a", { voiceId: "" })])],
  ])("απορρίπτει άκυρο voice ID στο %s", (_label, value) => {
    expect(episodeSchema.safeParse(value).success).toBe(false);
  });

  it("κανάλι: η προεπιλεγμένη φωνή μένει, το κενό γίνεται undefined", () => {
    const base = { ...history, name: "Custom", basedOn: "history-16-9" };
    const input = Object.fromEntries(Object.entries(base).filter(([key]) => key !== "id"));
    expect(presetInputSchema.parse({ ...input, defaultVoiceId: GEORGE }).defaultVoiceId).toBe(GEORGE);
    expect(presetInputSchema.parse({ ...input, defaultVoiceId: "" }).defaultVoiceId).toBeUndefined();
  });
});

// --- Reducer

describe("reducer: φωνή και νέος ήχος", () => {
  it("set-voice ορίζει και καθαρίζει τη φωνή του επεισοδίου", () => {
    const base = episode([scene("a")]);
    const set = episodeReducer(base, { type: "set-voice", voiceId: ` ${GEORGE} ` });
    expect(set.voiceId).toBe(GEORGE);
    const cleared = episodeReducer(set, { type: "set-voice", voiceId: undefined });
    expect("voiceId" in cleared).toBe(false);
    expect(cleared.scenes).toBe(base.scenes);
  });

  it("η φωνή της σκηνής αλλάζει με edit-scene, χωρίς να αγγίξει τον ήχο", () => {
    const base = episode([scene("a", { audioUrl: "/audio/a.mp3?v=1" })]);
    const next = episodeReducer(base, { type: "edit-scene", id: "a", patch: { voiceId: SARAH } });
    expect(next.scenes[0]).toEqual({ ...base.scenes[0], voiceId: SARAH });
  });

  it("audio-generated: νέο URL, διάρκεια και φωνή στο audioMeta· εικόνα, prompt, κάρτα και κείμενα μένουν", () => {
    const before = scene("a", {
      audioUrl: "/audio/a.wav?v=1",
      audioMeta: { durationInSeconds: 2, sourceText: "παλιό", provider: "placeholder" },
    });
    const audio: GeneratedAudio = { audioUrl: "/audio/a.mp3?v=2", durationInSeconds: 3.4, provider: "elevenlabs", voiceId: SARAH };
    const [after] = episodeReducer(episode([before]), {
      type: "audio-generated",
      id: "a",
      audio,
      sourceText: "νέο",
      voiceId: SARAH,
    }).scenes;
    expect(after.audioUrl).toBe("/audio/a.mp3?v=2");
    expect(after.audioMeta).toEqual({ durationInSeconds: 3.4, sourceText: "νέο", provider: "elevenlabs", voiceId: SARAH });
    expect(after.durationInSeconds).toBeCloseTo(3.4);
    const withoutAudio = (item: Scene) =>
      Object.fromEntries(
        Object.entries(item).filter(([key]) => !["audioUrl", "audioMeta", "durationInSeconds"].includes(key)),
      );
    expect(withoutAudio(after)).toEqual(withoutAudio(before));
  });

  it("χειροκίνητη διάρκεια: ο νέος ήχος δεν την αλλάζει· default φωνή = \"\"", () => {
    const manual = scene("a", { durationInSeconds: 9, isDurationManual: true });
    const [after] = episodeReducer(episode([manual]), {
      type: "audio-generated",
      id: "a",
      audio: { audioUrl: "/audio/a.wav?v=3", durationInSeconds: 2, provider: "placeholder" },
      sourceText: "x",
    }).scenes;
    expect(after.durationInSeconds).toBe(9);
    expect(after.audioMeta?.voiceId).toBe("");
  });
});

// --- API: force regenerate

describe("/api/scenes/audio: regenerate με άλλη φωνή", () => {
  let now = 1_700_000_000_000;
  beforeEach(() => {
    // Κάθε κλήση «αργότερα», ώστε το ?v= να διαφέρει όπως στην πραγματικότητα.
    vi.spyOn(Date, "now").mockImplementation(() => (now += 1000));
  });
  const mp3 = () => readFile(path.join(FIXTURES, "short.mp3"));
  const post = async (json: unknown) => {
    const response = await audioPOST(localRequest("/api/scenes/audio", { method: "POST", json }));
    return { status: response.status, body: (await response.json()) as GeneratedAudio & { force?: boolean; error?: string } };
  };
  const audioFile = (name: string) => path.join(project.root(), "public", "audio", name);

  it("χωρίς κλειδί: ο regenerate γράφει νέο αρχείο με νέο ?v= και το force επιστρέφεται", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "");
    const first = await post({ sceneId: "scene1", ttsText: "μία δύο τρεις" });
    const second = await post({ sceneId: "scene1", ttsText: "μία δύο τρεις τέσσερις πέντε έξι", force: true });
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.force).toBe(false);
    expect(second.body.force).toBe(true);
    expect(first.body.audioUrl).toMatch(/^\/audio\/scene1\.wav\?v=\d+$/);
    expect(second.body.audioUrl).toMatch(/^\/audio\/scene1\.wav\?v=\d+$/);
    expect(second.body.audioUrl).not.toBe(first.body.audioUrl);
    expect(second.body.durationInSeconds).toBeGreaterThan(first.body.durationInSeconds);
    expect(second.body.voiceId).toBe("");
  });

  it("με ElevenLabs: η φωνή της σκηνής στο URL, το κείμενο του Λεξικού Προφοράς, και το .wav αντικαθίσταται από .mp3", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "xi-test");
    vi.stubEnv("ELEVENLABS_VOICE_ID", DANIEL);
    const data = await mp3();
    const calls = stubFetch(() => new Response(new Uint8Array(data), { headers: { "content-type": "audio/mpeg" } }));
    // Ο παλιός δοκιμαστικός ήχος της σκηνής.
    vi.stubEnv("ELEVENLABS_API_KEY", "");
    await post({ sceneId: "scene2", ttsText: "παλιό" });
    expect(existsSync(audioFile("scene2.wav"))).toBe(true);
    vi.stubEnv("ELEVENLABS_API_KEY", "xi-test");

    const item = scene("scene2", { voiceId: SARAH });
    const { text, voiceId } = getSceneAudioRequest(item, { voiceId: GEORGE }, { defaultVoiceId: DANIEL }, RULES);
    const { status, body } = await post({ sceneId: "scene2", ttsText: text, voiceId, force: true });
    expect(status).toBe(200);
    expect(body).toMatchObject({ provider: "elevenlabs", voiceId: SARAH, force: true });
    expect(body.audioUrl).toMatch(/^\/audio\/scene2\.mp3\?v=\d+$/);
    expect(body.durationInSeconds).toBeGreaterThan(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain(`/text-to-speech/${SARAH}?`);
    expect(calls[0].body.text).toBe("Ψήνουμε στους 180 βαθμούς Κελσίου με 500 γραμμάρια αλεύρι.");
    expect(existsSync(audioFile("scene2.mp3"))).toBe(true);
    expect(existsSync(audioFile("scene2.wav"))).toBe(false);
  });

  it("χωρίς voiceId: η φωνή του .env (ELEVENLABS_VOICE_ID), με voiceId \"\" στην απάντηση", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "xi-test");
    vi.stubEnv("ELEVENLABS_VOICE_ID", DANIEL);
    const data = await mp3();
    const calls = stubFetch(() => new Response(new Uint8Array(data)));
    const { body } = await post({ sceneId: "scene3", ttsText: "γεια", force: true });
    expect(calls[0].url).toContain(`/text-to-speech/${DANIEL}?`);
    expect(body.voiceId).toBe("");
  });

  it("άγνωστη φωνή στο ElevenLabs: 502 με καθαρό μήνυμα, ο παλιός ήχος μένει", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "");
    await post({ sceneId: "scene4", ttsText: "παλιό" });
    vi.stubEnv("ELEVENLABS_API_KEY", "xi-test");
    stubFetch(() => new Response("not found", { status: 404 }));
    const { status, body } = await post({ sceneId: "scene4", ttsText: "νέο", voiceId: "Unknown1234567890abcd", force: true });
    expect(status).toBe(502);
    expect(body.error).toContain("δεν βρήκε τη φωνή");
    expect(existsSync(audioFile("scene4.wav"))).toBe(true);
  });

  it.each([
    ["voice ID με σύμβολα", { sceneId: "s", ttsText: "x", voiceId: "../voice" }],
    ["κενό voice ID", { sceneId: "s", ttsText: "x", voiceId: "" }],
    ["force που δεν είναι boolean", { sceneId: "s", ttsText: "x", force: "yes" }],
    ["κενό κείμενο", { sceneId: "s", ttsText: " ", force: true }],
  ])("απορρίπτει %s με 400", async (_label, json) => {
    expect((await post(json)).status).toBe(400);
  });

  it.each(foreignRequests("/api/scenes/audio", { method: "POST", json: { sceneId: "s", ttsText: "x", force: true } }))(
    "απορρίπτει αίτημα από %s με 403",
    async (_label, request) => {
      expect((await audioPOST(request())).status).toBe(403);
    },
  );
});

// --- Μαζικό regenerate

describe("μαζικό regenerate ήχου επεισοδίου", () => {
  it("ουρά: Generate All Audio = όσες χρειάζονται, force = όλες με κείμενο", () => {
    const ready = scene("a");
    const readyWithAudio = {
      ...ready,
      audioUrl: "/audio/a.mp3?v=1",
      audioMeta: { durationInSeconds: 2, provider: "elevenlabs" as const, voiceId: GEORGE, sourceText: getSceneAudioRequest(ready, {}, {}, RULES).text },
    };
    const scenes = [readyWithAudio, scene("b"), scene("c", { narrationText: "", ttsText: "" })];
    expect(getBatchAudioQueue(scenes, RULES).map((item) => item.id)).toEqual(["b"]);
    expect(getBatchAudioQueue(scenes, RULES, { force: true }).map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("νέα φωνή σε όλο το επεισόδιο: νέος ήχος παντού, εικόνες/κάρτες/κείμενα ανέπαφα, η σκηνή με δική της φωνή την κρατά", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "xi-test");
    vi.stubEnv("ELEVENLABS_VOICE_ID", DANIEL);
    let now = 1_800_000_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => (now += 1000));
    const data = await readFile(path.join(FIXTURES, "short.mp3"));
    const calls = stubFetch(() => new Response(new Uint8Array(data)));

    const old = (id: string) => ({
      audioUrl: `/audio/${id}.mp3?v=1`,
      audioMeta: { durationInSeconds: 1, sourceText: "παλιό", provider: "elevenlabs" as const, voiceId: GEORGE },
    });
    let current = episode(
      [
        scene("bulk1", old("bulk1")),
        scene("bulk2", { ...old("bulk2"), voiceId: SARAH }),
        scene("bulk3", { ...old("bulk3"), overlayCard: { type: "ingredients", heading: "Υλικά", items: ["500 γρ. αλεύρι"] } }),
        scene("bulk4", { narrationText: "", ttsText: "" }),
      ],
      { voiceId: GEORGE, seo: { youtubeTitles: ["t"], description: "d", tags: [], thumbnailPrompt: "p" } },
    );
    const preset = withVoice(DANIEL);
    // Ο χρήστης αλλάζει τη Φωνή Αφήγησης και πατά «Επαναδημιουργία ήχου σε όλες τις σκηνές».
    current = episodeReducer(current, { type: "set-voice", voiceId: DANIEL });
    const before = current;

    // Ό,τι κάνει το useBatchAudio με force, σκηνή-σκηνή.
    for (const item of getBatchAudioQueue(current.scenes, RULES, { force: true })) {
      const { text, voiceId } = getSceneAudioRequest(item, current, preset, RULES);
      const response = await audioPOST(
        localRequest("/api/scenes/audio", { method: "POST", json: { sceneId: item.id, ttsText: text, voiceId, force: true } }),
      );
      expect(response.status).toBe(200);
      const audio = (await response.json()) as GeneratedAudio;
      current = episodeReducer(current, { type: "audio-generated", id: item.id, audio, sourceText: text, voiceId });
    }

    expect(calls.map((call) => call.url.match(/text-to-speech\/(\w+)/)?.[1])).toEqual([DANIEL, SARAH, DANIEL]);
    for (const call of calls) expect(call.body.text).toContain("γραμμάρια");
    for (const [index, after] of current.scenes.entries()) {
      const was = before.scenes[index];
      // Ό,τι δεν είναι ήχος μένει ίδιο.
      for (const key of ["id", "title", "narrationText", "ttsText", "imageUrl", "imagePrompt", "overlayCard", "motionType", "voiceId"] as const) {
        expect(after[key], `${after.id}.${key}`).toEqual(was[key]);
      }
      if (after.id === "bulk4") {
        expect(after.audioUrl).toBeUndefined();
        continue;
      }
      expect(after.audioUrl).not.toBe(was.audioUrl);
      expect(after.audioUrl).toMatch(new RegExp(`^/audio/${after.id}\\.mp3\\?v=\\d+$`));
      expect(after.audioMeta?.voiceId).toBe(after.id === "bulk2" ? SARAH : DANIEL);
      expect(isRecordedWithOtherVoice(after, resolveVoice({ scene: after, episode: current, preset }))).toBe(false);
    }
    expect(current.seo).toEqual(before.seo);
    expect(current.title).toBe(before.title);
    expect(new Set(current.scenes.map((item) => item.audioUrl)).size).toBe(4);
  });
});

// --- /api/voices

describe("/api/voices", () => {
  const voices = async () => {
    const response = await voicesGET(localRequest("/api/voices"));
    return { status: response.status, body: (await response.json()) as { voices: { id: string }[]; source: string; hasElevenLabs: boolean; hasDefaultVoice: boolean; notice?: string } };
  };

  it("χωρίς κλειδί: οι έτοιμες φωνές, χωρίς κλήση στο ElevenLabs", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "");
    vi.stubEnv("ELEVENLABS_VOICE_ID", "");
    const calls = stubFetch(() => new Response("{}"));
    const { status, body } = await voices();
    expect(status).toBe(200);
    expect(body).toMatchObject({ source: "builtin", hasElevenLabs: false, hasDefaultVoice: false });
    expect(body.voices).toHaveLength(BUILT_IN_VOICES.length);
    expect(calls).toHaveLength(0);
  });

  it("με κλειδί: οι φωνές του λογαριασμού, μία κλήση (cache)", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "xi-test");
    vi.stubEnv("ELEVENLABS_VOICE_ID", DANIEL);
    const calls = stubFetch(() =>
      Response.json({ voices: [{ voice_id: "Clone12345678901234ab", name: "Η φωνή μου", category: "cloned", labels: {} }] }),
    );
    const first = await voices();
    const second = await voices();
    expect(first.body).toMatchObject({ source: "account", hasElevenLabs: true, hasDefaultVoice: true });
    expect(first.body.voices.map((voice) => voice.id)).toEqual(["Clone12345678901234ab"]);
    expect(second.body.voices).toEqual(first.body.voices);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.elevenlabs.io/v1/voices");
    expect(calls[0].headers.get("xi-api-key")).toBe("xi-test");
  });

  it.each([
    ["401", () => new Response("no", { status: 401 }), "απέρριψε"],
    ["500", () => new Response("no", { status: 500 }), "500"],
    ["χωρίς δίκτυο", () => { throw new TypeError("fetch failed"); }, "σύνδεση"],
  ] as const)("ElevenLabs %s: οι έτοιμες φωνές με εξήγηση", async (_label, respond, phrase) => {
    vi.stubEnv("ELEVENLABS_API_KEY", "xi-test");
    stubFetch(respond);
    const { status, body } = await voices();
    expect(status).toBe(200);
    expect(body.source).toBe("builtin");
    expect(body.notice).toContain(phrase);
  });

  it.each(foreignRequests("/api/voices"))("απορρίπτει αίτημα από %s με 403", async (_label, request) => {
    expect((await voicesGET(request())).status).toBe(403);
  });
});

// --- UI

describe("UI φωνής και regenerate", () => {
  const html = (element: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(element);
  const decode = (text: string) => text.replaceAll("&amp;", "&").replaceAll("&quot;", '"');

  it("VoiceSelect: κληρονομιά, ομάδες φύλου, προσαρμοσμένο Voice ID", () => {
    const markup = decode(
      html(createElement(VoiceSelect, { id: "v", label: "Φωνή Αφήγησης", value: undefined, inheritLabel: "Φωνή καναλιού (George)", voices: BUILT_IN_VOICES, onChange: () => undefined })),
    );
    expect(markup).toContain("Φωνή Αφήγησης");
    expect(markup).toContain('<option value="" selected="">Φωνή καναλιού (George)</option>');
    expect(markup).toContain('<optgroup label="Γυναικείες φωνές">');
    expect(markup).toContain('<optgroup label="Ανδρικές φωνές">');
    expect(markup).toContain("Προσαρμοσμένο Voice ID…");
    expect(markup).not.toContain('id="v-custom"');
  });

  it("VoiceSelect: ένα voice ID εκτός λίστας ανοίγει το πεδίο του", () => {
    const markup = html(
      createElement(VoiceSelect, { id: "v", label: "Φωνή", value: "MyOwnVoice1234567890", inheritLabel: "x", voices: BUILT_IN_VOICES, onChange: () => undefined }),
    );
    expect(markup).toContain('id="v-custom"');
    expect(markup).toContain('value="MyOwnVoice1234567890"');
    expect(markup).toMatch(/<option value="__custom__" selected="">/);
  });

  it("κάρτα σκηνής: «Regenerate φωνής» όταν υπάρχει ήχος, «Generate Audio» όταν όχι, και επιλογή φωνής", () => {
    const render = (item: Scene) =>
      decode(
        html(
          createElement(PronunciationProvider, null,
            createElement(SceneAudioField, { scene: item, episodeVoiceId: GEORGE, preset: withVoice(DANIEL), onGenerated: () => undefined, onVoiceChange: () => undefined }),
          ),
        ),
      );
    const withAudio = render(scene("a", { audioUrl: "/audio/a.mp3?v=1", audioMeta: { durationInSeconds: 2, sourceText: "x", provider: "elevenlabs", voiceId: SARAH } }));
    expect(withAudio).toContain("Regenerate φωνής");
    expect(withAudio).toContain("Φωνή σκηνής");
    expect(withAudio).toContain("Φωνή επεισοδίου (George)");
    // Ηχογραφήθηκε με τη Sarah, ενώ τώρα ισχύει ο George.
    expect(withAudio).toContain("ηχογραφήθηκε με άλλη φωνή (Sarah)");
    const withoutAudio = render(scene("b"));
    expect(withoutAudio).toContain("Generate Audio");
    expect(withoutAudio).not.toContain("Regenerate φωνής");
  });

  it("Panel Ήχου: Φωνή Αφήγησης και «Επαναδημιουργία ήχου σε όλες τις σκηνές»", () => {
    const markup = decode(
      html(
        createElement(NarrationVoicePanel, {
          episode: episode([scene("a", { audioUrl: "/audio/a.mp3?v=1", voiceId: SARAH }), scene("b")]),
          preset: withVoice(DANIEL),
          rules: RULES,
          running: false,
          dispatch: () => undefined,
          onRegenerateAll: () => undefined,
        }),
      ),
    );
    expect(markup).toContain("Φωνή Αφήγησης");
    expect(markup).toContain("Φωνή καναλιού (Daniel)");
    expect(markup).toContain("Επαναδημιουργία ήχου σε όλες τις σκηνές");
    expect(markup).toContain("1 σκηνή έχει δική της φωνή");
    // Το κουμπί είναι ενεργό (υπάρχουν σκηνές με κείμενο και δεν τρέχει άλλη παραγωγή).
    const button = /<button[^>]*>(?:(?!<\/button>)[^])*Επαναδημιουργία ήχου σε όλες τις σκηνές/u.exec(markup)?.[0] ?? "";
    expect(button).not.toBe("");
    expect(button).not.toMatch(/^<button[^>]* disabled=""/);
  });

  it("Panel Ήχου: απενεργοποιημένο όσο τρέχει μαζική παραγωγή ή όταν δεν υπάρχει κείμενο", () => {
    const render = (running: boolean, scenes: Scene[]) =>
      html(createElement(NarrationVoicePanel, { episode: episode(scenes), preset: history, rules: RULES, running, dispatch: () => undefined, onRegenerateAll: () => undefined }));
    const disabled = (markup: string) => {
      const match = /<button[^>]*>(?:(?!<\/button>)[^])*Επαναδημιουργία ήχου/u.exec(markup)?.[0] ?? "";
      expect(match).not.toBe("");
      return /^<button[^>]* disabled=""/.test(match);
    };
    expect(disabled(render(true, [scene("a")]))).toBe(true);
    expect(disabled(render(false, [scene("a", { narrationText: "", ttsText: "" })]))).toBe(true);
    expect(disabled(render(false, [scene("a")]))).toBe(false);
  });
});
