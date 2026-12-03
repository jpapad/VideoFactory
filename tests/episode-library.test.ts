import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { DELETE, GET, PUT } from "@/app/api/projects/[id]/route";
import { GET as LIST, POST } from "@/app/api/projects/route";
import type { EpisodeSummary } from "@/lib/episode-library";
import { getTtsInput } from "@/lib/scene";
import { markEpisodeExported } from "@/server/episodes-store";
import type { Episode, Scene } from "@/types/episode";
import type { PronunciationRule } from "@/types/pronunciation";
import { foreignRequests, localRequest, setupTempProject } from "./helpers";

const project = setupTempProject();
const root = () => project.root();
const file = (...segments: string[]) => path.join(root(), ...segments);
const exists = (target: string) =>
  access(target).then(
    () => true,
    () => false,
  );
const context = (id: string) => ({ params: Promise.resolve({ id }) });

async function writePublic(relative: string, content: string) {
  const target = file("public", relative);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

async function rules(): Promise<PronunciationRule[]> {
  return JSON.parse(await readFile(file("data", "pronunciations.json"), "utf8"))
    .rules;
}

async function post(body: unknown) {
  const response = await POST(
    localRequest("/api/projects", { method: "POST", json: body }),
  );
  return {
    status: response.status,
    body: (await response.json()) as { episode: Episode; error?: string },
  };
}

async function put(episode: Episode, id = episode.id) {
  const response = await PUT(
    localRequest(`/api/projects/${id}`, { method: "PUT", json: { episode } }),
    context(id),
  );
  return {
    status: response.status,
    body: (await response.json()) as { episode: Episode; error?: string },
  };
}

async function get(id: string) {
  const response = await GET(localRequest(`/api/projects/${id}`), context(id));
  return {
    status: response.status,
    body: (await response.json()) as { episode: Episode; error?: string },
  };
}

async function list() {
  const response = await LIST(localRequest("/api/projects"));
  return (await response.json()) as {
    episodes: EpisodeSummary[];
    errors: { file: string; error: string }[];
  };
}

async function remove(id: string) {
  const response = await DELETE(
    localRequest(`/api/projects/${id}`, { method: "DELETE" }),
    context(id),
  );
  return {
    status: response.status,
    body: (await response.json()) as {
      removedFiles: string[];
      keptFiles: string[];
      error?: string;
    },
  };
}

const scene = (id: string, order: number, patch: Partial<Scene> = {}): Scene => ({
  id,
  order,
  title: `Σκηνή ${order + 1}`,
  narrationText: "Καλημέρα κόσμε",
  ttsText: "",
  imageUrl: "",
  motionType: "zoom-in",
  durationInSeconds: 3,
  ...patch,
});

async function newEpisode(presetId = "history-16-9"): Promise<Episode> {
  const { status, body } = await post({ action: "create", presetId, title: "Δοκιμή" });
  expect(status).toBe(201);
  return body.episode;
}

describe("/api/projects: δημιουργία, λίστα, άνοιγμα", () => {
  it("νέο κενό επεισόδιο στο data/episodes/<id>.json, με status και updatedAt", async () => {
    const episode = await newEpisode("kids-16-9");
    expect(episode.id).toMatch(/^ep-[a-f0-9]{12}$/);
    expect(episode).toMatchObject({ presetId: "kids-16-9", scenes: [], status: "draft" });
    expect(new Date(episode.updatedAt!).toString()).not.toBe("Invalid Date");
    const stored = JSON.parse(
      await readFile(file("data", "episodes", `${episode.id}.json`), "utf8"),
    );
    expect(stored.id).toBe(episode.id);
  });

  it("άγνωστο κανάλι: 400", async () => {
    expect((await post({ action: "create", presetId: "custom-nope" })).status).toBe(400);
  });

  it("από το demo: νέο id και νέα ids σκηνών", async () => {
    const { status, body } = await post({ action: "create", template: "demo" });
    expect(status).toBe(201);
    expect(body.episode.title).toBe("Ο μύθος του Ικάρου");
    expect(body.episode.scenes).toHaveLength(3);
    expect(body.episode.id).not.toBe("demo-ikaros");
    for (const item of body.episode.scenes) expect(item.id).not.toMatch(/^demo-ikaros/);
  });

  it("η λίστα δίνει σύνοψη, τα πιο πρόσφατα πρώτα", async () => {
    const older = await newEpisode();
    const newer = await newEpisode("explainer-shorts-9-16");
    await put({
      ...newer,
      scenes: [scene("s-list", 0, { imageUrl: "/assets/s-list.png" })],
    });
    const { episodes } = await list();
    const ids = episodes.map((item) => item.id);
    expect(ids.indexOf(newer.id)).toBeLessThan(ids.indexOf(older.id));
    expect(episodes.find((item) => item.id === newer.id)).toMatchObject({
      presetId: "explainer-shorts-9-16",
      status: "draft",
      sceneCount: 1,
      durationInSeconds: 3,
      previewImageUrl: "/assets/s-list.png",
    });
  });

  it("GET ενός επεισοδίου· 404 αν δεν υπάρχει", async () => {
    const episode = await newEpisode();
    expect((await get(episode.id)).body.episode.id).toBe(episode.id);
    expect((await get("ep-doesnotexist")).status).toBe(404);
  });

  it.each(["..", "../data/presets", "a.b", "a b", "x".repeat(65), "%2e%2e"])(
    "απορρίπτει id «%s» πριν αγγίξει τον δίσκο (400)",
    async (id) => {
      expect((await get(id)).status).toBe(400);
      expect((await remove(id)).status).toBe(400);
    },
  );

  it("χαλασμένο αρχείο: φαίνεται στα errors, δεν σβήνεται, τα άλλα εμφανίζονται", async () => {
    const good = await newEpisode();
    const broken = file("data", "episodes", "ep-broken.json");
    await writeFile(broken, "{ όχι json");
    const result = await list();
    expect(result.episodes.some((item) => item.id === good.id)).toBe(true);
    expect(result.errors.map((item) => item.file)).toContain("ep-broken.json");
    expect(await exists(broken)).toBe(true);
    expect((await get("ep-broken")).status).toBe(500);
  });
});

describe("PUT: auto-save", () => {
  it("αποθηκεύει το περιεχόμενο και αγνοεί τα πεδία του server", async () => {
    const episode = await newEpisode();
    const { status, body } = await put({
      ...episode,
      title: "Νέος τίτλος",
      scenes: [scene("s-put", 0)],
      status: "exported",
      exportedVideoUrl: "/exports/fake.mp4",
      thumbnailUrl: "/assets/fake.jpg",
      exportFingerprint: "a".repeat(64),
    });
    expect(status).toBe(200);
    expect(body.episode.title).toBe("Νέος τίτλος");
    expect(body.episode.status).toBe("draft");
    expect(body.episode.exportedVideoUrl).toBeUndefined();
    expect(body.episode.thumbnailUrl).toBeUndefined();
    expect(body.episode.exportFingerprint).toBeUndefined();
  });

  it("id διαφορετικό από τη διεύθυνση: 400· επεισόδιο που δεν υπάρχει: 404", async () => {
    const episode = await newEpisode();
    expect((await put(episode, "ep-other")).status).toBe(400);
    expect((await put({ ...episode, id: "ep-ghost" })).status).toBe(404);
  });

  it("Audio Ready όταν κάθε σκηνή με κείμενο έχει ενημερωμένο ήχο", async () => {
    const episode = await newEpisode();
    const withAudio = scene("s-ready", 0, { audioUrl: "/audio/s-ready.wav" });
    withAudio.audioMeta = {
      durationInSeconds: 2,
      sourceText: getTtsInput(withAudio, await rules()),
      provider: "elevenlabs",
    };
    const ready = await put({ ...episode, scenes: [withAudio] });
    expect(ready.body.episode.status).toBe("audio-ready");
    const stale = await put({
      ...episode,
      scenes: [{ ...withAudio, narrationText: "Άλλο κείμενο" }],
    });
    expect(stale.body.episode.status).toBe("draft");
  });

  it("Exported μένει όσο το περιεχόμενο είναι αυτό του render· με αλλαγή γυρίζει πίσω", async () => {
    const episode = await newEpisode();
    const content = { ...episode, scenes: [scene("s-exp", 0)] };
    await put(content);
    await markEpisodeExported(content, `/exports/${episode.id}.mp4?v=1`);
    expect((await get(episode.id)).body.episode.status).toBe("exported");

    // Νέος τίτλος ή SEO δεν αλλάζουν το βίντεο.
    const retitled = await put({ ...content, title: "Άλλος τίτλος" });
    expect(retitled.body.episode.status).toBe("exported");

    const edited = await put({
      ...content,
      scenes: [scene("s-exp", 0, { narrationText: "Νέα αφήγηση" })],
    });
    expect(edited.body.episode.status).toBe("draft");
    expect(edited.body.episode.exportedVideoUrl).toBe(`/exports/${episode.id}.mp4?v=1`);
  });

  it("render επεισοδίου που δεν είναι στη βιβλιοθήκη: τίποτα δεν γράφεται", async () => {
    expect(
      await markEpisodeExported(
        { id: "ep-notinlibrary", title: "", presetId: "history-16-9", scenes: [] },
        "/exports/ep-notinlibrary.mp4",
      ),
    ).toBeNull();
    expect(await exists(file("data", "episodes", "ep-notinlibrary.json"))).toBe(false);
  });
});

describe("Duplicate", () => {
  let source: Episode;

  beforeEach(async () => {
    source = await newEpisode();
    await writePublic("audio/s-dup-1.mp3", "audio-1");
    await writePublic("assets/s-dup-1.png", "image-1");
    await writePublic("music/uploaded-dup.mp3", "music");
    const saved = await put({
      ...source,
      title: "Γεμιστά",
      scenes: [
        scene("s-dup-1", 0, {
          audioUrl: "/audio/s-dup-1.mp3?v=1",
          audioMeta: { durationInSeconds: 2, sourceText: "Καλημέρα κόσμε", provider: "elevenlabs" },
          imageUrl: "/assets/s-dup-1.png?v=1",
          imagePrompt: "stuffed tomatoes",
        }),
        scene("s-dup-2", 1, {
          // Ο ήχος λείπει από τον δίσκο: το αντίγραφο δεν πρέπει να δείχνει σε ανύπαρκτο αρχείο.
          audioUrl: "/audio/s-dup-missing.mp3",
          audioMeta: { durationInSeconds: 2, sourceText: "x", provider: "elevenlabs" },
        }),
      ],
      backgroundMusic: {
        url: "/music/uploaded-dup.mp3",
        name: "Δικό μου",
        volume: 0.25,
        duckingVolume: 0.08,
        loop: true,
      },
      subtitleStyleOverride: "pop-karaoke",
    });
    source = saved.body.episode;
  });

  it("νέο id, νέες σκηνές, ίδιο σενάριο και ρυθμίσεις, δικά του αντίγραφα αρχείων", async () => {
    const { status, body } = await post({ action: "duplicate", sourceId: source.id });
    expect(status).toBe(201);
    const copy = body.episode;
    expect(copy.id).not.toBe(source.id);
    expect(copy.title).toBe("Γεμιστά (αντίγραφο)");
    expect(copy.subtitleStyleOverride).toBe("pop-karaoke");
    expect(copy.scenes.map((item) => item.narrationText)).toEqual(
      source.scenes.map((item) => item.narrationText),
    );
    expect(copy.scenes[0].imagePrompt).toBe("stuffed tomatoes");

    const [first, second] = copy.scenes;
    expect(first.id).not.toBe("s-dup-1");
    expect(first.audioUrl).toMatch(new RegExp(`^/audio/${first.id}\\.mp3\\?v=\\d+$`));
    expect(first.imageUrl).toMatch(new RegExp(`^/assets/${first.id}\\.png\\?v=\\d+$`));
    expect(await readFile(file("public", "audio", `${first.id}.mp3`), "utf8")).toBe("audio-1");
    expect(await readFile(file("public", "assets", `${first.id}.png`), "utf8")).toBe("image-1");
    expect(first.audioMeta).toEqual(source.scenes[0].audioMeta);
    expect(second.audioUrl).toBeUndefined();
    expect(second.audioMeta).toBeUndefined();

    expect(copy.backgroundMusic?.url).not.toBe("/music/uploaded-dup.mp3");
    const musicCopy = copy.backgroundMusic!.url.split("?")[0];
    expect(await readFile(file("public", musicCopy), "utf8")).toBe("music");
    // Τα αρχικά αρχεία δεν αγγίζονται.
    expect(await readFile(file("public", "audio", "s-dup-1.mp3"), "utf8")).toBe("audio-1");
  });

  it("τα έτοιμα κομμάτια μουσικής μοιράζονται, δεν αντιγράφονται", async () => {
    await put({
      ...source,
      backgroundMusic: { ...source.backgroundMusic!, url: "/music/preset-ambient-pad.wav" },
    });
    const { body } = await post({ action: "duplicate", sourceId: source.id });
    expect(body.episode.backgroundMusic?.url).toBe("/music/preset-ambient-pad.wav");
  });

  it("Duplicate από επεισόδιο που δεν υπάρχει: 404", async () => {
    expect((await post({ action: "duplicate", sourceId: "ep-missing" })).status).toBe(404);
  });
});

describe("DELETE: Safe Asset Cleanup", () => {
  it("σβήνει μόνο τα δικά του αρχεία· κρατά κοινά, presets, music/presets και sfx", async () => {
    const episode = await newEpisode();
    const other = await newEpisode();
    for (const [relative, content] of [
      ["audio/s-del-own.mp3", "own audio"],
      ["assets/s-del-own.png", "own image"],
      ["audio/s-del-shared.mp3", "shared audio"],
      ["music/own-upload.mp3", "own music"],
      ["music/preset-soft-pulse.wav", "preset"],
      ["music/presets/history/library.mp3", "library"],
      ["sfx/whoosh.wav", "sfx"],
      [`exports/${episode.id}.mp4`, "video"],
      [`assets/thumbnail-${episode.id}.jpg`, "thumb"],
      [`assets/thumbbg-${episode.id}.png`, "thumb bg"],
      [`exports/${other.id}.mp4`, "other video"],
    ]) {
      await writePublic(relative, content);
    }
    await put({
      ...episode,
      scenes: [
        scene("s-del-own", 0, { audioUrl: "/audio/s-del-own.mp3?v=3", imageUrl: "/assets/s-del-own.png" }),
        scene("s-del-shared", 1, { audioUrl: "/audio/s-del-shared.mp3" }),
      ],
      backgroundMusic: { url: "/music/own-upload.mp3", name: "m", volume: 0.2, duckingVolume: 0.1, loop: true },
    });
    // Το άλλο επεισόδιο χρησιμοποιεί τον ίδιο ήχο και το έτοιμο κομμάτι.
    await put({
      ...other,
      scenes: [scene("s-del-shared", 0, { audioUrl: "/audio/s-del-shared.mp3?v=9" })],
      backgroundMusic: { url: "/music/preset-soft-pulse.wav", name: "p", volume: 0.2, duckingVolume: 0.1, loop: true },
    });

    const { status, body } = await remove(episode.id);
    expect(status).toBe(200);
    expect(body.removedFiles.sort()).toEqual(
      [
        "/audio/s-del-own.mp3",
        "/assets/s-del-own.png",
        "/music/own-upload.mp3",
        `/exports/${episode.id}.mp4`,
        `/assets/thumbnail-${episode.id}.jpg`,
        `/assets/thumbbg-${episode.id}.png`,
      ].sort(),
    );
    expect(body.keptFiles).toContain("/audio/s-del-shared.mp3");

    for (const relative of [
      "audio/s-del-own.mp3",
      "assets/s-del-own.png",
      "music/own-upload.mp3",
      `exports/${episode.id}.mp4`,
    ]) {
      expect(await exists(file("public", relative)), relative).toBe(false);
    }
    for (const relative of [
      "audio/s-del-shared.mp3",
      "music/preset-soft-pulse.wav",
      "music/presets/history/library.mp3",
      "sfx/whoosh.wav",
      `exports/${other.id}.mp4`,
    ]) {
      expect(await exists(file("public", relative)), relative).toBe(true);
    }
    expect(await exists(file("data", "episodes", `${episode.id}.json`))).toBe(false);
    expect((await get(episode.id)).status).toBe(404);
    expect((await remove(episode.id)).status).toBe(404);
    expect((await get(other.id)).status).toBe(200);
  });

  it("το thumbnail του επεισοδίου σβήνεται μαζί του", async () => {
    const episode = await newEpisode();
    await writePublic(`assets/thumbnail-${episode.id}.jpg`, "thumb");
    const { setEpisodeThumbnail } = await import("@/server/episodes-store");
    await setEpisodeThumbnail(episode.id, `/assets/thumbnail-${episode.id}.jpg?v=5`);
    const { body } = await remove(episode.id);
    expect(body.removedFiles).toContain(`/assets/thumbnail-${episode.id}.jpg`);
  });

  it("ένα επεισόδιο δεν μπορεί να σβήσει αρχεία έξω από audio/assets/exports/music", async () => {
    const episode = await newEpisode();
    await writePublic("audio/../sfx/page-turn.wav", "sfx");
    // Το schema δεν δέχεται τέτοιες διαδρομές καθόλου.
    const attempt = await put({
      ...episode,
      scenes: [scene("s-evil", 0, { audioUrl: "/audio/../sfx/page-turn.wav" })],
    });
    expect(attempt.status).toBe(400);
    await remove(episode.id);
    expect(await exists(file("public", "sfx", "page-turn.wav"))).toBe(true);
  });
});

describe("import (μεταφορά από το localStorage)", () => {
  const legacy = (): Episode => ({
    id: "demo-ikaros",
    title: "Ο μύθος του Ικάρου",
    presetId: "history-16-9",
    scenes: [scene("demo-ikaros-1", 0)],
  });

  it("γράφεται με το ίδιο id· δεύτερη φορά δεν διπλασιάζεται", async () => {
    const first = await post({ action: "import", episode: legacy() });
    expect(first.status).toBe(201);
    expect(first.body.episode.id).toBe("demo-ikaros");
    const again = await post({ action: "import", episode: legacy() });
    expect(again.status).toBe(200);
    expect(again.body.episode.id).toBe("demo-ikaros");
  });

  it("ίδιο id με άλλο περιεχόμενο: νέο id, το υπάρχον δεν αντικαθίσταται", async () => {
    const other = { ...legacy(), scenes: [scene("demo-ikaros-1", 0, { narrationText: "Άλλο" })] };
    const { status, body } = await post({ action: "import", episode: other });
    expect(status).toBe(201);
    expect(body.episode.id).not.toBe("demo-ikaros");
    expect((await get("demo-ikaros")).body.episode.scenes[0].narrationText).toBe(
      "Καλημέρα κόσμε",
    );
  });

  it("άκυρο επεισόδιο: 400", async () => {
    expect((await post({ action: "import", episode: { id: "x" } })).status).toBe(400);
  });
});

describe("μόνο τοπικές κλήσεις", () => {
  it.each(foreignRequests("/api/projects"))("GET/POST λίστας %s: 403", async (_label, make) => {
    expect((await LIST(make())).status).toBe(403);
    expect((await POST(make())).status).toBe(403);
  });

  it.each(foreignRequests("/api/projects/ep-x", { method: "PUT", json: {} }))(
    "GET/PUT/DELETE επεισοδίου %s: 403",
    async (_label, make) => {
      expect((await GET(make(), context("ep-x"))).status).toBe(403);
      expect((await PUT(make(), context("ep-x"))).status).toBe(403);
      expect((await DELETE(make(), context("ep-x"))).status).toBe(403);
    },
  );
});
