import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as brainstormPOST } from "@/app/api/brainstorm/route";
import { GET as packageGET } from "@/app/api/projects/[id]/package/route";
import { GET as episodeGET, PUT as episodePUT } from "@/app/api/projects/[id]/route";
import { POST as importPOST } from "@/app/api/projects/import/route";
import { GET as LIST, POST as projectsPOST } from "@/app/api/projects/route";
import {
  DELETE as seriesDELETE,
  GET as seriesGET,
  POST as seriesPOST,
  PUT as seriesPUT,
} from "@/app/api/series/route";
import { seriesForNewEpisode } from "@/components/studio/EpisodeLibraryDialog";
import { SeriesField } from "@/components/studio/SeriesField";
import { buildBrainstormPrompt } from "@/lib/brainstorm";
import type { EpisodeSummary } from "@/lib/episode-library";
import { episodeReducer } from "@/lib/episode-reducer";
import { episodeSchema } from "@/lib/episode-schema";
import { PROJECT_FORMAT, type ProjectManifest } from "@/lib/project-package";
import {
  findEpisodeSeries,
  groupBySeries,
  matchesSeriesFilter,
  readActiveSeries,
  seriesForChannel,
  writeActiveSeries,
} from "@/lib/series";
import { BUILT_IN_VOICES } from "@/lib/voices";
import { getPreset } from "@/presets";
import { createZip, readZip } from "@/server/zip";
import type { Episode, EpisodeSeo, Series } from "@/types/episode";
import {
  claudeStream,
  foreignRequests,
  localRequest,
  setupTempProject,
  stubFetch,
} from "./helpers";

const project = setupTempProject();
const file = (...segments: string[]) => path.join(project.root(), ...segments);
const context = (id: string) => ({ params: Promise.resolve({ id }) });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const S = (id: string, channelId: string, name: string, extra: Partial<Series> = {}): Series => ({
  id,
  channelId,
  name,
  ...extra,
});

// --- Καθαρή λογική

describe("σειρές ανά κανάλι (lib/series)", () => {
  const all = [
    S("series-kids2", "kids-16-9", "Μύθοι του Αισώπου"),
    S("series-hist1", "history-16-9", "Βυζάντιο"),
    S("series-kids1", "kids-16-9", "Ανδερσεν"),
  ];

  it("μόνο οι σειρές του καναλιού, αλφαβητικά", () => {
    expect(seriesForChannel(all, "kids-16-9").map((s) => s.id)).toEqual(["series-kids1", "series-kids2"]);
    expect(seriesForChannel(all, "history-16-9").map((s) => s.name)).toEqual(["Βυζάντιο"]);
    expect(seriesForChannel(all, "gastronomy-16-9")).toEqual([]);
  });

  it("η σειρά ενός επεισοδίου μετρά μόνο αν υπάρχει και είναι του καναλιού του", () => {
    expect(findEpisodeSeries(all, { presetId: "kids-16-9", seriesId: "series-kids1" })?.name).toBe("Ανδερσεν");
    expect(findEpisodeSeries(all, { presetId: "history-16-9", seriesId: "series-kids1" })).toBeNull();
    expect(findEpisodeSeries(all, { presetId: "kids-16-9", seriesId: "series-gone1" })).toBeNull();
    expect(findEpisodeSeries(all, { presetId: "kids-16-9" })).toBeNull();
  });

  it("φίλτρο: όλες, χωρίς σειρά (και σβησμένη σειρά), μία σειρά", () => {
    const inSeries = { presetId: "kids-16-9", seriesId: "series-kids1" };
    const without = { presetId: "kids-16-9" };
    const dangling = { presetId: "kids-16-9", seriesId: "series-gone1" };
    expect([inSeries, without, dangling].map((e) => matchesSeriesFilter(e, "all", all))).toEqual([true, true, true]);
    expect([inSeries, without, dangling].map((e) => matchesSeriesFilter(e, "none", all))).toEqual([false, true, true]);
    expect([inSeries, without, dangling].map((e) => matchesSeriesFilter(e, "series-kids1", all))).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("ομαδοποίηση: σειρές αλφαβητικά, «Χωρίς σειρά» στο τέλος, χωρίς άδειες ομάδες", () => {
    const kids = seriesForChannel(all, "kids-16-9");
    const items = [
      { id: "a", presetId: "kids-16-9", seriesId: "series-kids2" },
      { id: "b", presetId: "kids-16-9" },
      { id: "c", presetId: "kids-16-9", seriesId: "series-kids2" },
      { id: "d", presetId: "kids-16-9", seriesId: "series-gone1" },
    ];
    expect(groupBySeries(items, kids).map((g) => [g.series?.id ?? null, g.items.map((i) => i.id)])).toEqual([
      ["series-kids2", ["a", "c"]],
      [null, ["b", "d"]],
    ]);
    expect(groupBySeries([], kids)).toEqual([]);
  });

  it("ενεργή σειρά ανά κανάλι στον browser (αγνοεί άκυρες τιμές και σφάλματα)", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
      removeItem: (key: string) => void map.delete(key),
    };
    writeActiveSeries(storage, "kids-16-9", "series-kids1");
    expect(readActiveSeries(storage, "kids-16-9")).toBe("series-kids1");
    expect(readActiveSeries(storage, "history-16-9")).toBeUndefined();
    writeActiveSeries(storage, "kids-16-9", undefined);
    expect(readActiveSeries(storage, "kids-16-9")).toBeUndefined();
    map.set("videofactory:active-series:kids-16-9", "../evil");
    expect(readActiveSeries(storage, "kids-16-9")).toBeUndefined();
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readActiveSeries(broken, "kids-16-9")).toBeUndefined();
    expect(readActiveSeries(null, "kids-16-9")).toBeUndefined();
  });

  it("νέο επεισόδιο της Βιβλιοθήκης: σειρά φίλτρου, αλλιώς η ενεργή, ποτέ σειρά άλλου καναλιού", () => {
    const kids = seriesForChannel(all, "kids-16-9");
    expect(seriesForNewEpisode("series-kids2", "series-kids1", kids)).toBe("series-kids2");
    expect(seriesForNewEpisode("all", "series-kids1", kids)).toBe("series-kids1");
    expect(seriesForNewEpisode("none", "series-kids1", kids)).toBeUndefined();
    expect(seriesForNewEpisode("all", "series-hist1", kids)).toBeUndefined();
    expect(seriesForNewEpisode("all", undefined, kids)).toBeUndefined();
  });
});

describe("reducer: σειρά επεισοδίου", () => {
  const seo: EpisodeSeo = { youtubeTitles: [], description: "", tags: [], thumbnailPrompt: "" };
  const base: Episode = { id: "ep-r", title: "", presetId: "kids-16-9", scenes: [], seriesId: "series-kids1" };

  it("set-series ορίζει ή αφαιρεί (χωρίς κενό πεδίο στο JSON)", () => {
    expect(episodeReducer(base, { type: "set-series", seriesId: "series-kids2" }).seriesId).toBe("series-kids2");
    const none = episodeReducer(base, { type: "set-series", seriesId: undefined });
    expect(none).not.toHaveProperty("seriesId");
  });

  it("άλλο κανάλι: το επεισόδιο μένει χωρίς σειρά· ίδιο κανάλι: τίποτα δεν αλλάζει", () => {
    const moved = episodeReducer(base, { type: "set-preset", presetId: "history-16-9" });
    expect(moved.presetId).toBe("history-16-9");
    expect(moved).not.toHaveProperty("seriesId");
    expect(episodeReducer(base, { type: "set-preset", presetId: "kids-16-9" })).toBe(base);
  });

  it("load-pack: η σειρά της Δημιουργίας από Ιδέα μπαίνει με αντικατάσταση", () => {
    const pack = { type: "load-pack" as const, title: "Νέο", scenes: [], seo };
    expect(
      episodeReducer(base, { ...pack, presetId: "kids-16-9", mode: "replace", seriesId: "series-kids2" }).seriesId,
    ).toBe("series-kids2");
    expect(
      episodeReducer(base, { ...pack, presetId: "kids-16-9", mode: "replace", seriesId: null }),
    ).not.toHaveProperty("seriesId");
    // Χωρίς seriesId: ίδιο κανάλι κρατά τη σειρά, άλλο κανάλι τη χάνει.
    expect(episodeReducer(base, { ...pack, presetId: "kids-16-9", mode: "replace" }).seriesId).toBe("series-kids1");
    expect(episodeReducer(base, { ...pack, presetId: "history-16-9", mode: "replace" })).not.toHaveProperty(
      "seriesId",
    );
    // Προσθήκη στο τέλος: το επεισόδιο μένει στη σειρά του.
    expect(
      episodeReducer(base, { ...pack, presetId: "history-16-9", mode: "append", seriesId: "series-kids2" }).seriesId,
    ).toBe("series-kids1");
  });

  it("schema: επεισόδιο χωρίς σειρά ισχύει όπως πάντα· άκυρο seriesId απορρίπτεται", () => {
    const { seriesId: _drop, ...legacy } = base;
    void _drop;
    expect(episodeSchema.safeParse(legacy).success).toBe(true);
    expect(episodeSchema.safeParse(base).success).toBe(true);
    expect(episodeSchema.safeParse({ ...base, seriesId: "../x" }).success).toBe(false);
  });
});

// --- API

async function api(response: Response) {
  return { status: response.status, body: (await response.json()) as Record<string, unknown> & { error?: string } };
}

const createSeries = async (json: unknown) =>
  api(await seriesPOST(localRequest("/api/series", { method: "POST", json })));
const listSeries = async (channelId?: string) =>
  api(await seriesGET(localRequest(`/api/series${channelId ? `?channelId=${channelId}` : ""}`)));
const projects = async (json: unknown) =>
  api(await projectsPOST(localRequest("/api/projects", { method: "POST", json })));

describe("/api/series", () => {
  it("δημιουργία και φόρτωση μόνο των σειρών του καναλιού", async () => {
    const a = await createSeries({ channelId: "kids-16-9", name: "  Παραμύθια Γκριμ ", description: "Κλασικά" });
    expect(a.status).toBe(201);
    const created = a.body.series as Series;
    expect(created).toMatchObject({ channelId: "kids-16-9", name: "Παραμύθια Γκριμ", description: "Κλασικά" });
    expect(created.id).toMatch(/^series-[a-z0-9]{10}$/);
    await createSeries({ channelId: "history-16-9", name: "Μικρασία" });

    const kids = (await listSeries("kids-16-9")).body.series as Series[];
    expect(kids.map((s) => s.name)).toContain("Παραμύθια Γκριμ");
    expect(kids.every((s) => s.channelId === "kids-16-9")).toBe(true);
    const everything = (await listSeries()).body.series as Series[];
    expect(everything.some((s) => s.channelId === "history-16-9")).toBe(true);
    const stored = JSON.parse(await readFile(file("data", "series.json"), "utf8")) as { series: Series[] };
    expect(stored.series.length).toBe(everything.length);
  });

  it("ίδιο όνομα στο ίδιο κανάλι: 409· σε άλλο κανάλι επιτρέπεται", async () => {
    await createSeries({ channelId: "kids-16-9", name: "Διπλή" });
    expect((await createSeries({ channelId: "kids-16-9", name: "ΔΙΠΛΗ" })).status).toBe(409);
    expect((await createSeries({ channelId: "history-16-9", name: "Διπλή" })).status).toBe(201);
  });

  it("άγνωστο κανάλι 422, κενό όνομα 400, άκυρο channelId 400", async () => {
    expect((await createSeries({ channelId: "custom-nothere", name: "Χ" })).status).toBe(422);
    expect((await createSeries({ channelId: "kids-16-9", name: "   " })).status).toBe(400);
    expect((await listSeries("Bad Channel")).status).toBe(400);
  });

  it("PUT: νέο όνομα, περιγραφή και φωνή· το κανάλι δεν αλλάζει", async () => {
    const created = (await createSeries({ channelId: "kids-16-9", name: "Προς αλλαγή" })).body.series as Series;
    const response = await api(
      await seriesPUT(
        localRequest("/api/series", {
          method: "PUT",
          json: { id: created.id, name: "Άλλαξε", defaultVoiceId: BUILT_IN_VOICES[0].id, channelId: "history-16-9" },
        }),
      ),
    );
    expect(response.status).toBe(200);
    expect(response.body.series).toMatchObject({
      id: created.id,
      channelId: "kids-16-9",
      name: "Άλλαξε",
      defaultVoiceId: BUILT_IN_VOICES[0].id,
    });
    expect(
      (await seriesPUT(localRequest("/api/series", { method: "PUT", json: { id: "series-missing1", name: "x" } })))
        .status,
    ).toBe(404);
  });

  it.each(foreignRequests("/api/series"))("%s: 403", async (_label, request) => {
    expect((await seriesGET(request())).status).toBe(403);
  });
});

describe("νέο επεισόδιο στη σειρά και αλλαγή σειράς", () => {
  it("το νέο επεισόδιο παίρνει το seriesId (και τη φωνή της σειράς)", async () => {
    const series = (
      await createSeries({ channelId: "kids-16-9", name: "Με φωνή", defaultVoiceId: BUILT_IN_VOICES[1].id })
    ).body.series as Series;
    const { status, body } = await projects({ action: "create", presetId: "kids-16-9", seriesId: series.id });
    expect(status).toBe(201);
    const episode = body.episode as Episode;
    expect(episode.seriesId).toBe(series.id);
    expect(episode.voiceId).toBe(BUILT_IN_VOICES[1].id);

    const { episodes } = (await api(await LIST(localRequest("/api/projects")))).body as unknown as {
      episodes: EpisodeSummary[];
    };
    expect(episodes.find((item) => item.id === episode.id)?.seriesId).toBe(series.id);
  });

  it("χωρίς σειρά: όπως πάντα, χωρίς seriesId", async () => {
    const episode = (await projects({ action: "create", presetId: "kids-16-9" })).body.episode as Episode;
    expect(episode).not.toHaveProperty("seriesId");
  });

  it("σειρά άλλου καναλιού 422, άγνωστη σειρά 404", async () => {
    const history = (await createSeries({ channelId: "history-16-9", name: "Μόνο ιστορία" })).body.series as Series;
    expect((await projects({ action: "create", presetId: "kids-16-9", seriesId: history.id })).status).toBe(422);
    expect((await projects({ action: "create", presetId: "kids-16-9", seriesId: "series-nothere1" })).status).toBe(404);
  });

  it("set-series: αλλαγή και αφαίρεση σειράς υπάρχοντος επεισοδίου, χωρίς να αλλάξει το status", async () => {
    const first = (await createSeries({ channelId: "kids-16-9", name: "Πρώτη" })).body.series as Series;
    const episode = (await projects({ action: "create", presetId: "kids-16-9" })).body.episode as Episode;
    const moved = await projects({ action: "set-series", id: episode.id, seriesId: first.id });
    expect(moved.status).toBe(200);
    expect((moved.body.episode as Episode).seriesId).toBe(first.id);
    expect((moved.body.episode as Episode).status).toBe(episode.status);
    const cleared = await projects({ action: "set-series", id: episode.id, seriesId: null });
    expect(cleared.body.episode).not.toHaveProperty("seriesId");

    const other = (await createSeries({ channelId: "history-16-9", name: "Ξένη" })).body.series as Series;
    expect((await projects({ action: "set-series", id: episode.id, seriesId: other.id })).status).toBe(422);
    expect((await projects({ action: "set-series", id: "ep-missing", seriesId: null })).status).toBe(404);
  });

  it("διαγραφή σειράς: τα επεισόδια μένουν, χωρίς σειρά", async () => {
    const doomed = (await createSeries({ channelId: "kids-16-9", name: "Προς διαγραφή" })).body.series as Series;
    const a = (await projects({ action: "create", presetId: "kids-16-9", seriesId: doomed.id })).body.episode as Episode;
    const b = (await projects({ action: "create", presetId: "kids-16-9", seriesId: doomed.id })).body.episode as Episode;
    const response = await api(
      await seriesDELETE(localRequest(`/api/series?id=${doomed.id}`, { method: "DELETE" })),
    );
    expect(response.body).toEqual({ deleted: doomed.id, episodesUpdated: 2 });
    for (const id of [a.id, b.id]) {
      const stored = (await api(await episodeGET(localRequest(`/api/projects/${id}`), context(id)))).body
        .episode as Episode;
      expect(stored).not.toHaveProperty("seriesId");
    }
    expect((await seriesDELETE(localRequest(`/api/series?id=${doomed.id}`, { method: "DELETE" }))).status).toBe(404);
    expect((await seriesDELETE(localRequest("/api/series?id=../x", { method: "DELETE" }))).status).toBe(400);
  });

  it("παλιό επεισόδιο στον δίσκο χωρίς seriesId: φορτώνει και αποθηκεύεται κανονικά", async () => {
    const legacy = { id: "ep-legacy1", title: "Παλιό", presetId: "kids-16-9", scenes: [] };
    await mkdir(file("data", "episodes"), { recursive: true });
    await writeFile(file("data", "episodes", "ep-legacy1.json"), JSON.stringify(legacy));
    const loaded = await api(await episodeGET(localRequest("/api/projects/ep-legacy1"), context("ep-legacy1")));
    expect(loaded.status).toBe(200);
    expect(loaded.body.episode).not.toHaveProperty("seriesId");
    const saved = await api(
      await episodePUT(
        localRequest("/api/projects/ep-legacy1", { method: "PUT", json: { episode: { ...legacy, title: "Νέο" } } }),
        context("ep-legacy1"),
      ),
    );
    expect(saved.status).toBe(200);
  });
});

describe("Brainstormer με σειρά", () => {
  const preset = getPreset("kids-16-9");

  it("χωρίς σειρά το prompt είναι ακριβώς όπως πριν· με σειρά, οι ιδέες ταιριάζουν σε αυτήν", () => {
    const base = { categoryPrompt: "Παραμύθια", preset };
    expect(buildBrainstormPrompt({ ...base, series: null })).toEqual(buildBrainstormPrompt(base));
    const withSeries = buildBrainstormPrompt({
      ...base,
      series: { name: "Μύθοι του Αισώπου", description: "Ζώα με δίδαγμα" },
    });
    expect(withSeries.system).toContain('series "Μύθοι του Αισώπου" (Ζώα με δίδαγμα)');
    expect(withSeries.user).toBe(buildBrainstormPrompt(base).user);
  });

  it("η σειρά φτάνει στο LLM· σειρά άλλου καναλιού δίνει 422", async () => {
    const series = (
      await createSeries({ channelId: "kids-16-9", name: "Αίσωπος", description: "Ζώα με δίδαγμα" })
    ).body.series as Series;
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    const calls = stubFetch(() =>
      claudeStream(
        JSON.stringify({
          suggestions: [{ title: "Ο λαγός και η χελώνα", hook: "Ποιος κερδίζει;", suggestedBlueprint: "fairytale" }],
        }),
      ),
    );
    const post = (json: unknown) => brainstormPOST(localRequest("/api/brainstorm", { method: "POST", json }));
    const response = await post({ categoryPrompt: "Παραμύθια", presetId: "kids-16-9", seriesId: series.id });
    expect(response.status).toBe(200);
    expect(JSON.stringify(calls[0].body.system)).toContain("Αίσωπος");

    const other = (await createSeries({ channelId: "history-16-9", name: "Αρχαία" })).body.series as Series;
    expect((await post({ categoryPrompt: "Παραμύθια", presetId: "kids-16-9", seriesId: other.id })).status).toBe(422);
  });
});

describe("Φάκελος Έργου με σειρά", () => {
  const zipOf = async (id: string) =>
    new Uint8Array(await (await packageGET(localRequest(`/api/projects/${id}/package`), context(id))).arrayBuffer());
  const importZip = async (data: Uint8Array) => {
    const form = new FormData();
    form.append("file", new File([data as Uint8Array<ArrayBuffer>], "p.zip"));
    return api(await importPOST(localRequest("/api/projects/import", { method: "POST", body: form })));
  };
  const manifestOf = (data: Uint8Array) => {
    const [, json] = [...readZip(data)].find(([name]) => name.endsWith("project.json"))!;
    return JSON.parse(new TextDecoder().decode(json)) as ProjectManifest;
  };

  it("project.json κρατά τη σειρά· η εισαγωγή τη βρίσκει, ή τη φτιάχνει αν λείπει", async () => {
    const series = (
      await createSeries({ channelId: "kids-16-9", name: "Ταξιδεύουσα", description: "Για το zip" })
    ).body.series as Series;
    const episode = (await projects({ action: "create", presetId: "kids-16-9", seriesId: series.id })).body
      .episode as Episode;
    const data = await zipOf(episode.id);
    const manifest = manifestOf(data);
    expect(manifest.episode.seriesId).toBe(series.id);
    expect(manifest.series).toEqual({ id: series.id, name: "Ταξιδεύουσα", description: "Για το zip" });

    // Ίδιο Studio: ίδια σειρά.
    const same = await importZip(data);
    expect((same.body.episode as Episode).seriesId).toBe(series.id);
    expect(same.body.notes).toEqual([]);

    // «Άλλος υπολογιστής»: η σειρά λείπει και ξαναφτιάχνεται με το ίδιο id.
    await seriesDELETE(localRequest(`/api/series?id=${series.id}`, { method: "DELETE" }));
    const restored = await importZip(data);
    expect((restored.body.episode as Episode).seriesId).toBe(series.id);
    expect(restored.body.notes).toContain("Η σειρά «Ταξιδεύουσα» προστέθηκε στο κανάλι.");
    const kids = (await listSeries("kids-16-9")).body.series as Series[];
    expect(kids.filter((s) => s.name === "Ταξιδεύουσα")).toHaveLength(1);
  });

  it("σειρά με το ίδιο όνομα αλλά άλλο id: το επεισόδιο μπαίνει σε αυτήν", async () => {
    const local = (await createSeries({ channelId: "kids-16-9", name: "Κοινό όνομα" })).body.series as Series;
    const manifest = {
      format: PROJECT_FORMAT,
      schemaVersion: 1,
      series: { id: "series-elsewhere1", name: "ΚΟΙΝΟ ΟΝΟΜΑ" },
      episode: { title: "Από αλλού", presetId: "kids-16-9", seriesId: "series-elsewhere1", scenes: [] },
    };
    const result = await importZip(
      createZip([{ name: "project.json", data: new TextEncoder().encode(JSON.stringify(manifest)) }]),
    );
    expect(result.status).toBe(201);
    expect((result.body.episode as Episode).seriesId).toBe(local.id);
  });

  it("παλιός φάκελος χωρίς σειρά (ή άγνωστο κανάλι): το επεισόδιο ανοίγει χωρίς σειρά", async () => {
    const legacy = {
      format: PROJECT_FORMAT,
      schemaVersion: 1,
      episode: { title: "Παλιό", presetId: "kids-16-9", seriesId: "series-orphan1", scenes: [] },
    };
    const old = await importZip(
      createZip([{ name: "project.json", data: new TextEncoder().encode(JSON.stringify(legacy)) }]),
    );
    expect(old.status).toBe(201);
    expect(old.body.episode).not.toHaveProperty("seriesId");

    const otherChannel = {
      ...legacy,
      series: { id: "series-orphan1", name: "Ορφανή" },
      episode: { ...legacy.episode, presetId: "unknown-channel" },
    };
    const moved = await importZip(
      createZip([{ name: "project.json", data: new TextEncoder().encode(JSON.stringify(otherChannel)) }]),
    );
    expect(moved.status).toBe(201);
    expect(moved.body.episode).not.toHaveProperty("seriesId");
  });
});

describe("<SeriesField />", () => {
  const series = [S("series-aaaa1", "kids-16-9", "Ανδερσεν"), S("series-bbbb1", "kids-16-9", "Γκριμ")];
  const render = (value: string | undefined) =>
    renderToStaticMarkup(
      createElement(SeriesField, {
        id: "f",
        channelId: "kids-16-9",
        value,
        onChange: () => undefined,
        series,
      }),
    );

  it("«Χωρίς σειρά», οι σειρές του καναλιού και «+ Νέα σειρά…»", () => {
    const html = render("series-bbbb1");
    const options = [...html.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)<\/option>/g)].map((m) => [m[1], m[2]]);
    expect(options).toEqual([
      ["", "Χωρίς σειρά"],
      ["series-aaaa1", "Ανδερσεν"],
      ["series-bbbb1", "Γκριμ"],
      ["__new-series__", "+ Νέα σειρά…"],
    ]);
    expect(html).toMatch(/<option value="series-bbbb1" selected="">/);
  });

  it("σειρά που δεν υπάρχει πια φαίνεται ως «Χωρίς σειρά»", () => {
    expect(render("series-gone11")).toMatch(/<option value="" selected="">Χωρίς σειρά/);
  });
});
