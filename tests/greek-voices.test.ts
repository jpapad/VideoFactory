import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as previewPOST } from "@/app/api/voices/preview/route";
import { GET as voicesGET } from "@/app/api/voices/route";
import { NarrationVoicePanel } from "@/components/studio/NarrationVoicePanel";
import { SceneAudioField } from "@/components/studio/SceneAudioField";
import { VoiceSelect } from "@/components/studio/VoiceSelect";
import { PronunciationProvider } from "@/hooks/usePronunciations";
import {
  BUILT_IN_VOICES,
  createPreviewCache,
  GREEK_GROUP_LABEL,
  groupVoices,
  isGreekVoiceData,
  mergeGreekVoices,
  parseGreekVoiceIds,
  VOICE_PREVIEW_TEXT,
  voiceOptionLabel,
  voicesFromElevenLabs,
  type VoiceOption,
} from "@/lib/voices";
import { getPreset } from "@/presets";
import { clearVoicePreviewCache } from "@/server/tts/preview";
import { clearVoiceCache } from "@/server/tts/voices";
import type { Episode, Scene } from "@/types/episode";
import {
  FIXTURES,
  foreignRequests,
  localRequest,
  setupTempProject,
  stubFetch,
} from "./helpers";

const project = setupTempProject();

const GEORGE = "JBFqnCBsd6RMkjVDRZzb";
const NIKOS = "Nikos123456789012345";
const ELENI = "Eleni123456789012345";
const ACCOUNT_GREEK = "Greek123456789012345";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  clearVoiceCache();
  clearVoicePreviewCache();
});

const voice = (id: string, extra: Partial<VoiceOption> = {}): VoiceOption => ({
  id,
  name: id,
  description: "περιγραφή",
  gender: "female",
  source: "account",
  ...extra,
});

// --- Ανίχνευση

describe("ανίχνευση ελληνικών φωνών", () => {
  it.each([
    ["verified_languages el", { verified_languages: [{ language: "el" }] }],
    ["verified_languages locale el-GR", { verified_languages: [{ language: "xx", locale: "el-GR" }] }],
    ["verified_languages accent", { verified_languages: [{ language: "en", accent: "Greek" }] }],
    ["labels.language greek", { labels: { language: "Greek" } }],
    ["labels.language el", { labels: { language: "el" } }],
    ["labels.accent", { labels: { accent: "greek" } }],
    ["όνομα στα ελληνικά", { name: "Ελληνίδα αφηγήτρια" }],
    ["όνομα στα αγγλικά", { name: "Greek Narrator" }],
    ["περιγραφή", { name: "Nikos", description: "A warm voice from Greece" }],
    ["labels.description", { name: "Maria", labels: { description: "ελληνική φωνή" } }],
  ])("%s → ελληνική", (_label, data) => {
    expect(isGreekVoiceData(data)).toBe(true);
  });

  it.each([
    ["αγγλική", { name: "George", labels: { accent: "british", language: "en" }, verified_languages: [{ language: "en" }] }],
    ["χωρίς πληροφορίες", { name: "Elena" }],
    ["el μέσα σε λέξη", { name: "Elle", labels: { language: "eld" } }],
    ["κενά πεδία", { labels: null, verified_languages: null }],
  ])("%s → όχι", (_label, data) => {
    expect(isGreekVoiceData(data)).toBe(false);
  });

  it("φωνές του λογαριασμού: isGreek από verified_languages και labels, και στις premade", () => {
    const voices = voicesFromElevenLabs({
      voices: [
        { voice_id: ACCOUNT_GREEK, name: "Δήμητρα", category: "professional", labels: { gender: "female" }, verified_languages: [{ language: "el", locale: "el-GR" }] },
        { voice_id: GEORGE, name: "George", category: "premade", verified_languages: [{ language: "en" }, { language: "el" }] },
        { voice_id: "Plain123456789012345", name: "Plain", category: "cloned", labels: { accent: "american" } },
        { voice_id: "Broken12345678901234", name: "Broken", verified_languages: "oops" },
      ],
    });
    expect(voices.map((item) => [item.id, Boolean(item.isGreek)])).toEqual([
      [ACCOUNT_GREEK, true],
      [GEORGE, true],
      ["Plain123456789012345", false],
      ["Broken12345678901234", false],
    ]);
    // Η premade κρατά την ελληνική μας περιγραφή.
    expect(voices[1].description).toContain("Ανδρική");
  });
});

// --- ELEVENLABS_GREEK_VOICE_IDS

describe("ELEVENLABS_GREEK_VOICE_IDS", () => {
  it("δέχεται id, id:Όνομα και id:Όνομα|φύλο (και στα ελληνικά, με τόνους)", () => {
    const voices = parseGreekVoiceIds(
      ` ${NIKOS}:Νίκος|male , ${ELENI}:Ελένη|Γυναικεία,Plain123456789012345 ; Other123456789012345:Άννα|F`,
    );
    expect(voices.map(({ id, name, gender }) => [id, name, gender])).toEqual([
      [NIKOS, "Νίκος", "male"],
      [ELENI, "Ελένη", "female"],
      ["Plain123456789012345", "Ελληνική φωνή 3", "neutral"],
      ["Other123456789012345", "Άννα", "female"],
    ]);
    for (const item of voices) expect(item).toMatchObject({ source: "env", isGreek: true });
    expect(voices[0].description).toBe("Ανδρική, ελληνική (από το .env.local)");
    expect(parseGreekVoiceIds(`${NIKOS}:Νίκος|ανδρική`)[0].gender).toBe("male");
  });

  it("αγνοεί άκυρα και διπλά ids, και κενό ή απόν", () => {
    expect(parseGreekVoiceIds(`../etc:Κακό, ${NIKOS}, ${NIKOS}:Διπλό, a b`).map((item) => item.id)).toEqual([NIKOS]);
    expect(parseGreekVoiceIds("")).toEqual([]);
    expect(parseGreekVoiceIds(undefined)).toEqual([]);
  });

  it("merge: του .env πρώτες, μετά οι ελληνικές του λογαριασμού, μετά οι υπόλοιπες, χωρίς διπλές", () => {
    const account = [
      voice("Zeta1234567890123456", { name: "Zeta" }),
      voice(ACCOUNT_GREEK, { name: "Δήμητρα", isGreek: true }),
      voice(ELENI, { name: "Eleni (λογαριασμός)", gender: "neutral", description: "Δική σου φωνή" }),
    ];
    const merged = mergeGreekVoices(account, parseGreekVoiceIds(`${NIKOS}:Νίκος|male,${ELENI}:Ελένη|female`));
    expect(merged.map((item) => item.id)).toEqual([NIKOS, ELENI, ACCOUNT_GREEK, "Zeta1234567890123456"]);
    // Η φωνή που υπάρχει και στον λογαριασμό παίρνει όνομα και φύλο από το .env, και δεν διπλασιάζεται.
    expect(merged[1]).toMatchObject({ name: "Ελένη", gender: "female", source: "env", isGreek: true, description: "Δική σου φωνή" });
    // Χωρίς όνομα στο .env: κρατά το όνομα του λογαριασμού.
    expect(mergeGreekVoices(account, parseGreekVoiceIds(ELENI))[0].name).toBe("Eleni (λογαριασμός)");
  });
});

// --- Ομαδοποίηση

describe("ομάδες του dropdown", () => {
  it("Ελληνικές Φωνές (EL) πρώτη ομάδα (του .env πρώτες, με τη σειρά τους), μετά οι πολυγλωσσικές", () => {
    const voices = mergeGreekVoices(
      [...BUILT_IN_VOICES, voice(ACCOUNT_GREEK, { name: "Άλφα", isGreek: true, gender: "female" })],
      parseGreekVoiceIds(`${NIKOS}:Ωμέγα|male,${ELENI}:Βήτα|female`),
    );
    const groups = groupVoices(voices);
    expect(groups.map((group) => group.label)).toEqual([GREEK_GROUP_LABEL, "Γυναικείες φωνές", "Ανδρικές φωνές"]);
    expect(groups[0].voices.map((item) => item.name)).toEqual(["Ωμέγα", "Βήτα", "Άλφα"]);
    // Μια ελληνική φωνή δεν εμφανίζεται δεύτερη φορά στις πολυγλωσσικές.
    expect(groups.slice(1).flatMap((group) => group.voices).some((item) => item.isGreek)).toBe(false);
  });

  it("χωρίς ελληνικές: οι ομάδες όπως πριν", () => {
    expect(groupVoices(BUILT_IN_VOICES).map((group) => group.key)).toEqual(["female", "male"]);
  });

  it("στις ελληνικές, η επιλογή γράφει Ανδρική/Γυναικεία", () => {
    expect(voiceOptionLabel(voice(ACCOUNT_GREEK, { name: "Δήμητρα", isGreek: true, description: "Δική σου φωνή" }))).toBe(
      "Δήμητρα — Γυναικεία · Δική σου φωνή",
    );
    expect(voiceOptionLabel(parseGreekVoiceIds(`${NIKOS}:Νίκος|male`)[0])).toBe("Νίκος — Ανδρική, ελληνική (από το .env.local)");
    expect(voiceOptionLabel(BUILT_IN_VOICES[0])).toBe(`${BUILT_IN_VOICES[0].name} — ${BUILT_IN_VOICES[0].description}`);
  });
});

// --- /api/voices

describe("/api/voices με ελληνικές φωνές", () => {
  const get = async () =>
    (await (await voicesGET(localRequest("/api/voices"))).json()) as {
      voices: VoiceOption[];
      source: string;
      greekCount: number;
    };

  it("χωρίς κλειδί: οι φωνές του ELEVENLABS_GREEK_VOICE_IDS πρώτες", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "");
    vi.stubEnv("ELEVENLABS_GREEK_VOICE_IDS", `${NIKOS}:Νίκος|male`);
    const body = await get();
    expect(body.source).toBe("builtin");
    expect(body.voices[0]).toMatchObject({ id: NIKOS, isGreek: true, source: "env" });
    expect(body.voices).toHaveLength(BUILT_IN_VOICES.length + 1);
    expect(body.greekCount).toBe(1);
  });

  it("με κλειδί: ελληνικές του λογαριασμού και του .env πρώτες, greekCount", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "xi-test");
    vi.stubEnv("ELEVENLABS_GREEK_VOICE_IDS", ELENI);
    stubFetch(() =>
      Response.json({
        voices: [
          { voice_id: GEORGE, name: "George", category: "premade", verified_languages: [{ language: "en" }] },
          { voice_id: ACCOUNT_GREEK, name: "Δήμητρα", labels: { language: "el", gender: "female" } },
        ],
      }),
    );
    const body = await get();
    expect(body.source).toBe("account");
    expect(body.voices.map((item) => item.id)).toEqual([ELENI, ACCOUNT_GREEK, GEORGE]);
    expect(body.greekCount).toBe(2);
  });

  it("χωρίς ELEVENLABS_GREEK_VOICE_IDS και χωρίς ελληνικές: greekCount 0, ίδια λίστα με πριν", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "");
    vi.stubEnv("ELEVENLABS_GREEK_VOICE_IDS", "");
    const body = await get();
    expect(body.greekCount).toBe(0);
    expect(body.voices.map((item) => item.id)).toEqual(BUILT_IN_VOICES.map((item) => item.id));
  });
});

// --- Cache δειγμάτων

describe("cache δειγμάτων ανά φωνή", () => {
  it("2η ακρόαση της ίδιας φωνής: από τη μνήμη, χωρίς νέο αίτημα", async () => {
    const load = vi.fn(async (voiceId: string | undefined) => `audio:${voiceId ?? "default"}`);
    const cache = createPreviewCache(load);
    const first = cache.get(GEORGE);
    const second = cache.get(` ${GEORGE} `);
    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(await second.value).toBe(`audio:${GEORGE}`);
    expect(load).toHaveBeenCalledTimes(1);
    // Άλλη φωνή: νέο αίτημα. undefined και "" = η ίδια (default) φωνή.
    await cache.get(NIKOS).value;
    await cache.get(undefined).value;
    expect(cache.get("").cached).toBe(true);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("ταυτόχρονα κλικ μοιράζονται ένα αίτημα· ένα σφάλμα δεν μένει στο cache", async () => {
    let attempt = 0;
    const cache = createPreviewCache(async () => {
      attempt += 1;
      if (attempt === 1) throw new Error("ElevenLabs down");
      return "ok";
    });
    const a = cache.get(GEORGE);
    const b = cache.get(GEORGE);
    expect(b.value).toBe(a.value);
    await expect(a.value).rejects.toThrow("ElevenLabs down");
    await Promise.resolve();
    expect(cache.has(GEORGE)).toBe(false);
    expect(await cache.get(GEORGE).value).toBe("ok");
    expect(attempt).toBe(2);
  });

  it("με όριο: τα παλιότερα φεύγουν και αποδεσμεύονται (onEvict)", async () => {
    const evicted: string[] = [];
    const cache = createPreviewCache(async (voiceId) => `clip:${voiceId}`, { limit: 2, onEvict: (value) => evicted.push(value) });
    await cache.get("A1").value;
    await cache.get("B2").value;
    await cache.get("A1").value; // το A1 γίνεται πιο πρόσφατο
    await cache.get("C3").value;
    await Promise.resolve();
    expect(cache.size).toBe(2);
    expect(cache.has("A1")).toBe(true);
    expect(cache.has("B2")).toBe(false);
    expect(evicted).toEqual(["clip:B2"]);
  });
});

// --- /api/voices/preview

describe("/api/voices/preview", () => {
  let mp3: Buffer;
  beforeEach(async () => {
    mp3 = await readFile(path.join(FIXTURES, "short.mp3"));
  });
  const post = (json: unknown) => previewPOST(localRequest("/api/voices/preview", { method: "POST", json }));

  it("με ElevenLabs: ελληνικό δείγμα, 1η φορά miss, 2η hit χωρίς νέα χρέωση", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "xi-test");
    const calls = stubFetch(() => new Response(new Uint8Array(mp3)));
    const first = await post({ voiceId: NIKOS });
    expect(first.status).toBe(200);
    expect(first.headers.get("content-type")).toBe("audio/mpeg");
    expect(first.headers.get("x-tts-provider")).toBe("elevenlabs");
    expect(first.headers.get("x-preview-cache")).toBe("miss");
    expect(new Uint8Array(await first.arrayBuffer())).toEqual(new Uint8Array(mp3));
    const second = await post({ voiceId: NIKOS });
    expect(second.headers.get("x-preview-cache")).toBe("hit");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain(`/text-to-speech/${NIKOS}?`);
    expect(calls[0].body.text).toBe(VOICE_PREVIEW_TEXT);
    expect(VOICE_PREVIEW_TEXT).toMatch(/στα ελληνικά/u);
    // Άλλη φωνή: νέα κλήση.
    expect((await post({ voiceId: ELENI })).headers.get("x-preview-cache")).toBe("miss");
    expect(calls).toHaveLength(2);
  });

  it("χωρίς voiceId: η φωνή του .env, με κοινό cache με το ίδιο id", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "xi-test");
    vi.stubEnv("ELEVENLABS_VOICE_ID", GEORGE);
    const calls = stubFetch(() => new Response(new Uint8Array(mp3)));
    expect((await post({})).headers.get("x-preview-cache")).toBe("miss");
    expect((await post({ voiceId: GEORGE })).headers.get("x-preview-cache")).toBe("hit");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toContain(`/text-to-speech/${GEORGE}?`);
  });

  it("χωρίς κλειδί: δοκιμαστικός τόνος (wav), χωρίς κλήση έξω", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "");
    const calls = stubFetch(() => new Response("no"));
    const response = await post({ voiceId: NIKOS });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("audio/wav");
    expect(response.headers.get("x-tts-provider")).toBe("placeholder");
    expect(calls).toHaveLength(0);
  });

  it("σφάλμα ElevenLabs: 502 με μήνυμα, και η επόμενη ακρόαση ξαναδοκιμάζει", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "xi-test");
    let fail = true;
    const calls = stubFetch(() => (fail ? new Response("nope", { status: 404 }) : new Response(new Uint8Array(mp3))));
    const failed = await post({ voiceId: NIKOS });
    expect(failed.status).toBe(502);
    expect(((await failed.json()) as { error: string }).error).toContain("δεν βρήκε τη φωνή");
    fail = false;
    const retried = await post({ voiceId: NIKOS });
    expect(retried.status).toBe(200);
    expect(retried.headers.get("x-preview-cache")).toBe("miss");
    expect(calls).toHaveLength(2);
  });

  it("δεν γράφει αρχείο και δεν αγγίζει τις σκηνές", async () => {
    vi.stubEnv("ELEVENLABS_API_KEY", "");
    await post({ voiceId: NIKOS });
    expect(existsSync(path.join(project.root(), "public", "audio"))).toBe(false);
  });

  it.each([
    ["voice ID με σύμβολα", { voiceId: "../x" }],
    ["κενό voice ID", { voiceId: "" }],
  ])("απορρίπτει %s με 400", async (_label, json) => {
    expect((await post(json)).status).toBe(400);
  });

  it.each(foreignRequests("/api/voices/preview", { method: "POST", json: {} }))(
    "απορρίπτει αίτημα από %s με 403",
    async (_label, request) => {
      expect((await previewPOST(request())).status).toBe(403);
    },
  );
});

// --- UI

describe("UI: ελληνικές φωνές και ακρόαση δείγματος", () => {
  const greekList = mergeGreekVoices(BUILT_IN_VOICES, parseGreekVoiceIds(`${NIKOS}:Νίκος|male`));
  const render = (props: Partial<Parameters<typeof VoiceSelect>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(VoiceSelect, {
        id: "v",
        label: "Φωνή Αφήγησης",
        value: undefined,
        inheritLabel: "Φωνή καναλιού",
        voices: greekList,
        onChange: () => undefined,
        ...props,
      }),
    );

  it("Ελληνικές Φωνές (EL) πρώτη ομάδα, πριν το Προσαρμοσμένο Voice ID, και η σημείωση για τα ελληνικά", () => {
    const html = render();
    const greek = html.indexOf(`<optgroup label="${GREEK_GROUP_LABEL}">`);
    expect(greek).toBeGreaterThan(-1);
    expect(greek).toBeLessThan(html.indexOf('<optgroup label="Γυναικείες φωνές">'));
    expect(html.indexOf("Προσαρμοσμένο Voice ID…")).toBeGreaterThan(html.indexOf('<optgroup label="Ανδρικές φωνές">'));
    expect(html).toContain("Νίκος — Ανδρική, ελληνική (από το .env.local)");
    expect(html).toContain("Όλες οι φωνές ElevenLabs (multilingual_v2 / flash_v2_5) μιλούν και");
    expect(html).toContain("Οι «Ελληνικές Φωνές (EL)» είναι πρώτες.");
  });

  it("«Ακρόαση δείγματος» μόνο όπου ζητείται", () => {
    expect(render({ preview: { inheritedVoiceId: GEORGE } })).toContain("Ακρόαση δείγματος");
    expect(render()).not.toContain("Ακρόαση δείγματος");
    // Και με Προσαρμοσμένο Voice ID.
    expect(render({ value: "Custom12345678901234", preview: { inheritedVoiceId: undefined } })).toContain("Ακρόαση δείγματος");
  });

  it("Panel Ήχου (Φωνή Αφήγησης) έχει ακρόαση· η κάρτα σκηνής όχι", () => {
    const preset = getPreset("history-16-9");
    const scene: Scene = { id: "a", order: 0, narrationText: "Γεια", ttsText: "", imageUrl: "", motionType: "zoom-in", durationInSeconds: 3 };
    const episode: Episode = { id: "e", title: "t", presetId: preset.id, scenes: [scene] };
    const panel = renderToStaticMarkup(
      createElement(NarrationVoicePanel, { episode, preset, rules: [], running: false, dispatch: () => undefined, onRegenerateAll: () => undefined }),
    );
    expect(panel).toContain("Ακρόαση δείγματος");
    const field = renderToStaticMarkup(
      createElement(PronunciationProvider, null,
        createElement(SceneAudioField, { scene, preset, onGenerated: () => undefined, onVoiceChange: () => undefined }),
      ),
    );
    expect(field).not.toContain("Ακρόαση δείγματος");
  });
});
