import { copyFile, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as clipFileGET } from "@/app/api/brand-clips/[file]/route";
import { GET as clipsGET } from "@/app/api/brand-clips/route";
import { GET as packageGET } from "@/app/api/projects/[id]/package/route";
import { PUT } from "@/app/api/projects/[id]/route";
import { POST as importPOST } from "@/app/api/projects/import/route";
import { BrandClipsPanel } from "@/components/studio/BrandClipsPanel";
import {
  BRAND_CLIP_FILE_PATTERN,
  brandClipFileNames,
  brandClipFrames,
  buildBrandClipsProps,
  getBrandClipsLayout,
  getCompositionDurationInFrames,
  getMissingBrandClips,
  normalizeBrandClips,
  resolveBrandClipSettings,
  type BrandClipStatuses,
} from "@/lib/brand-clips";
import { getRenderedContent } from "@/lib/episode-library";
import { episodeReducer } from "@/lib/episode-reducer";
import { episodeSchema } from "@/lib/episode-schema";
import { channelPresetSchema } from "@/lib/preset-schema";
import { PROJECT_FORMAT, type ProjectManifest } from "@/lib/project-package";
import { buildTimeline, getEpisodeDurationInFrames } from "@/lib/timing";
import { getPreset } from "@/presets";
import { calculateEpisodeMetadata } from "@/remotion/EpisodeComposition";
import {
  getBrandClipStatuses,
  probeBrandClip,
  resolveRenderBrandClips,
} from "@/server/brand-clips";
import { createEpisode, markEpisodeExported, requireEpisode } from "@/server/episodes-store";
import { createZip, readZip } from "@/server/zip";
import type { BrandClipsConfig, ChannelPreset, Episode, Scene } from "@/types/episode";
import { FIXTURES, localRequest, setupTempProject } from "./helpers";

const project = setupTempProject();
const FPS = 30;
const PRESET = getPreset("history-16-9");
const SHORTS = getPreset("explainer-shorts-9-16");
/** Το fixture video-only.mp4 διαρκεί 0,2 δευτερόλεπτα (6 frames στα 30 fps). */
const FIXTURE_FRAMES = 6;
const context = (id: string) => ({ params: Promise.resolve({ id }) });

function scene(id: string, order: number, patch: Partial<Scene> = {}): Scene {
  return {
    id,
    order,
    title: `Σκηνή ${id}`,
    narrationText: "",
    ttsText: "",
    imageUrl: "",
    motionType: "zoom-in",
    durationInSeconds: 2,
    ...patch,
  };
}

function episode(patch: Partial<Episode> = {}): Episode {
  return {
    id: "ep-clips",
    title: "Intro & Outro",
    presetId: PRESET.id,
    scenes: [scene("a", 0), scene("b", 1, { durationInSeconds: 3 }), scene("c", 2)],
    ...patch,
  };
}

const withChannel = (brandClips?: BrandClipsConfig): ChannelPreset => ({ ...PRESET, brandClips });

const brandDir = () => path.join(project.root(), "public", "assets", "brand");

async function putClip(fileName: string, fixture = "video-only.mp4") {
  await mkdir(brandDir(), { recursive: true });
  await copyFile(path.join(FIXTURES, fixture), path.join(brandDir(), fileName));
}

const AVAILABLE: BrandClipStatuses = {
  intro: { kind: "intro", available: true, fileName: "intro.mp4", url: "/api/brand-clips/intro.mp4?v=1", durationInSeconds: 2.5 },
  outro: { kind: "outro", available: true, fileName: "outro.mp4", url: "/api/brand-clips/outro.mp4?v=1", durationInSeconds: 4 },
};
const MISSING: BrandClipStatuses = {
  intro: { kind: "intro", available: false, fileName: "intro.mp4", problem: "Λείπει" },
  outro: { kind: "outro", available: false, fileName: "outro.mp4", problem: "Λείπει" },
};

beforeEach(async () => {
  await rm(brandDir(), { recursive: true, force: true });
});

// --- Ρυθμίσεις & κληρονομιά

describe("ρυθμίσεις Intro/Outro: επεισόδιο -> κανάλι -> όχι", () => {
  it("παλιό επεισόδιο και παλιό κανάλι: χωρίς clips", () => {
    expect(resolveBrandClipSettings(episode(), PRESET)).toEqual({
      intro: { enabled: false, source: "default" },
      outro: { enabled: false, source: "default" },
    });
  });

  it("το κανάλι ορίζει την προεπιλογή, το επεισόδιο την αλλάζει ανά clip", () => {
    const channel = withChannel({ intro: true, outro: true });
    expect(resolveBrandClipSettings(episode(), channel).intro).toEqual({ enabled: true, source: "channel" });
    const settings = resolveBrandClipSettings(episode({ brandClips: { outro: false } }), channel);
    expect(settings.intro).toEqual({ enabled: true, source: "channel" });
    expect(settings.outro).toEqual({ enabled: false, source: "episode" });
    expect(resolveBrandClipSettings(episode({ brandClips: { intro: true } }), PRESET).intro.enabled).toBe(true);
  });

  it("reducer: ναι / όχι / όπως το κανάλι, χωρίς κενό πεδίο στο JSON", () => {
    let ep = episodeReducer(episode(), { type: "set-brand-clip", kind: "intro", value: true });
    expect(ep.brandClips).toEqual({ intro: true });
    ep = episodeReducer(ep, { type: "set-brand-clip", kind: "outro", value: false });
    expect(ep.brandClips).toEqual({ intro: true, outro: false });
    ep = episodeReducer(ep, { type: "set-brand-clip", kind: "intro", value: undefined });
    ep = episodeReducer(ep, { type: "set-brand-clip", kind: "outro", value: undefined });
    expect(ep).not.toHaveProperty("brandClips");
    expect(ep.scenes).toEqual(episode().scenes);
  });

  it("schema: παλιό επεισόδιο μένει ίδιο· άγνωστη τιμή αγνοείται χωρίς σφάλμα", () => {
    const legacy = episode();
    const parsed = episodeSchema.parse(legacy);
    expect(JSON.stringify(parsed)).toBe(JSON.stringify(legacy));
    expect(getRenderedContent(parsed)).not.toContain("brandClips");

    expect(episodeSchema.parse({ ...legacy, brandClips: { intro: true, outro: "yes" } }).brandClips).toEqual({ intro: true });
    const invalid = episodeSchema.parse({ ...legacy, brandClips: "λάθος" });
    expect(invalid.brandClips).toBeUndefined();
    expect(JSON.stringify(invalid)).toBe(JSON.stringify(legacy));
    expect(normalizeBrandClips({})).toBeUndefined();
  });

  it("κανάλι: η προεπιλογή αποθηκεύεται, τα παλιά κανάλια δεν αλλάζουν", () => {
    expect(channelPresetSchema.parse(PRESET)).not.toHaveProperty("brandClips");
    expect(channelPresetSchema.parse({ ...PRESET, brandClips: { intro: true } }).brandClips).toEqual({ intro: true });
  });
});

// --- Χρονισμοί

describe("χρονισμοί: οι σκηνές δεν αλλάζουν", () => {
  const ep = episode();
  const settings = resolveBrandClipSettings(episode({ brandClips: { intro: true, outro: true } }), PRESET);

  it("τα clips προστίθενται πριν και μετά· η διάρκεια των σκηνών μένει ίδια", () => {
    const clips = buildBrandClipsProps(settings, AVAILABLE, FPS);
    expect(clips).toEqual({
      intro: { src: "/api/brand-clips/intro.mp4?v=1", durationInFrames: 75 },
      outro: { src: "/api/brand-clips/outro.mp4?v=1", durationInFrames: 120 },
    });
    const main = getEpisodeDurationInFrames(ep.scenes, FPS);
    expect(getBrandClipsLayout(ep, FPS, clips)).toEqual({
      introFrames: 75,
      mainFrames: main,
      outroFrames: 120,
      outroFrom: 75 + main,
      totalFrames: 75 + main + 120,
    });
    // Το timeline των σκηνών (θέσεις, διάρκειες, μεταβάσεις) δεν εξαρτάται από τα clips.
    expect(buildTimeline(ep.scenes, FPS).map((entry) => [entry.from, entry.durationInFrames])).toEqual([
      [0, 60],
      [60, 90],
      [150, 60],
    ]);
  });

  it("η σύνθεση (Preview και render) παίρνει τη συνολική διάρκεια", async () => {
    const clips = buildBrandClipsProps(settings, AVAILABLE, FPS);
    const meta = await calculateEpisodeMetadata({
      props: { episode: ep, preset: PRESET, brandClips: clips },
    } as Parameters<typeof calculateEpisodeMetadata>[0]);
    expect(meta.durationInFrames).toBe(75 + 210 + 120);
    const plain = await calculateEpisodeMetadata({
      props: { episode: ep, preset: PRESET },
    } as Parameters<typeof calculateEpisodeMetadata>[0]);
    expect(plain.durationInFrames).toBe(getEpisodeDurationInFrames(ep.scenes, FPS));
  });

  it("απενεργοποιημένα ή χωρίς αρχείο: ακριβώς η διάρκεια χωρίς clips", () => {
    const off = resolveBrandClipSettings(episode(), PRESET);
    expect(buildBrandClipsProps(off, AVAILABLE, FPS)).toBeUndefined();
    expect(buildBrandClipsProps(settings, MISSING, FPS)).toBeUndefined();
    expect(buildBrandClipsProps(settings, null, FPS)).toBeUndefined();
    expect(getCompositionDurationInFrames(ep, FPS, undefined)).toBe(getEpisodeDurationInFrames(ep.scenes, FPS));
    // Μόνο το outro: η πρώτη σκηνή ξεκινά στο 0.
    const outroOnly = buildBrandClipsProps(settings, { ...AVAILABLE, intro: MISSING.intro }, FPS);
    expect(getBrandClipsLayout(ep, FPS, outroOnly).introFrames).toBe(0);
    expect(getMissingBrandClips(settings, { ...AVAILABLE, intro: MISSING.intro })).toEqual(["intro"]);
    expect(getMissingBrandClips(off, MISSING)).toEqual([]);
  });

  it("frames προς τα κάτω (κανένα καρέ μετά το τέλος του αρχείου), τουλάχιστον 1", () => {
    expect(brandClipFrames(2.99, FPS)).toBe(89);
    expect(brandClipFrames(0.01, FPS)).toBe(1);
  });
});

// --- Αρχεία στον δίσκο

describe("αρχεία public/assets/brand/", () => {
  it("ονόματα: πρώτα των αναλογιών του καναλιού, μετά το γενικό· τίποτα άλλο", () => {
    expect(brandClipFileNames("intro", "9:16")).toEqual(["intro-9x16.mp4", "intro.mp4"]);
    expect(brandClipFileNames("outro", "16:9")).toEqual(["outro-16x9.mp4", "outro.mp4"]);
    for (const bad of ["../intro.mp4", "intro.mov", "logo.mp4", "intro-4x3.mp4", "intro.mp4/x"]) {
      expect(BRAND_CLIP_FILE_PATTERN.test(bad)).toBe(false);
    }
  });

  it("χωρίς φάκελο: όλα λείπουν, με σαφές μήνυμα, χωρίς σφάλμα", async () => {
    const statuses = await getBrandClipStatuses("16:9");
    expect(statuses.intro).toMatchObject({ available: false, fileName: "intro.mp4" });
    expect(statuses.intro.problem).toContain("public/assets/brand/intro.mp4");
    expect(statuses.outro.available).toBe(false);
  });

  it("υπάρχον αρχείο: διάρκεια και URL· το ειδικό 9x16 προτιμάται στα κάθετα κανάλια", async () => {
    await putClip("intro.mp4");
    await putClip("intro-9x16.mp4");
    const wide = await probeBrandClip("intro", "16:9");
    expect(wide).toMatchObject({ available: true, fileName: "intro.mp4" });
    expect(wide.durationInSeconds).toBeCloseTo(0.2, 2);
    expect(wide.url).toMatch(/^\/api\/brand-clips\/intro\.mp4\?v=\d+$/);
    expect((await probeBrandClip("intro", "9:16")).fileName).toBe("intro-9x16.mp4");
  });

  it("χαλασμένο αρχείο: παραλείπεται με μήνυμα, όχι σφάλμα", async () => {
    await mkdir(brandDir(), { recursive: true });
    await writeFile(path.join(brandDir(), "outro.mp4"), "όχι βίντεο");
    const status = await probeBrandClip("outro", "16:9");
    expect(status.available).toBe(false);
    expect(status.problem).toContain("δεν διαβάζεται");
  });

  it("API: κατάσταση ανά αναλογίες και σερβίρισμα μόνο των επιτρεπτών ονομάτων (με Range)", async () => {
    await putClip("outro-9x16.mp4");
    const response = await clipsGET(localRequest("/api/brand-clips?aspect=9:16"));
    const { clips } = (await response.json()) as { clips: BrandClipStatuses };
    expect(clips.intro.available).toBe(false);
    expect(clips.outro).toMatchObject({ available: true, fileName: "outro-9x16.mp4" });

    const file = (name: string, init?: RequestInit) =>
      clipFileGET(localRequest(`/api/brand-clips/${name}`, init), { params: Promise.resolve({ file: name }) });
    const ok = await file("outro-9x16.mp4");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("video/mp4");
    const ranged = await file("outro-9x16.mp4", { headers: { range: "bytes=0-9" } });
    expect(ranged.status).toBe(206);
    expect((await file("intro.mp4")).status).toBe(404);
    expect((await file("..%2F..%2Fdata%2Fepisodes.json")).status).toBe(404);
  });
});

// --- Render

describe("render: ο server ελέγχει τον δίσκο", () => {
  it("ενεργό clip που λείπει παραλείπεται· το render συνεχίζει με όσα υπάρχουν", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const ep = episode({ brandClips: { intro: true, outro: true } });
    expect(await resolveRenderBrandClips(ep, PRESET, "http://127.0.0.1:3000")).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(2);

    await putClip("outro.mp4");
    const clips = await resolveRenderBrandClips(ep, PRESET, "http://127.0.0.1:3000");
    expect(clips?.intro).toBeUndefined();
    expect(clips?.outro?.src).toMatch(/^http:\/\/127\.0\.0\.1:3000\/api\/brand-clips\/outro\.mp4\?v=\d+$/);
    expect(clips?.outro?.durationInFrames).toBe(FIXTURE_FRAMES);
    warn.mockRestore();
  });

  it("απενεργοποιημένα: κανένας έλεγχος, ίδιο render με πριν", async () => {
    await putClip("intro.mp4");
    expect(await resolveRenderBrandClips(episode(), PRESET, "")).toBeUndefined();
    expect(await resolveRenderBrandClips(episode({ brandClips: { intro: false } }), withChannel({ intro: true }), "")).toBeUndefined();
    const fromChannel = await resolveRenderBrandClips(episode(), { ...SHORTS, brandClips: { intro: true } }, "");
    expect(fromChannel?.intro?.durationInFrames).toBe(FIXTURE_FRAMES);
  });
});

// --- Ολοκληρωμένο έργο & Φάκελος Έργου

async function put(ep: Episode): Promise<Episode> {
  const response = await PUT(
    localRequest(`/api/projects/${ep.id}`, { method: "PUT", json: { episode: ep } }),
    context(ep.id),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { episode: Episode }).episode;
}

async function exportedEpisode(id: string, brandClips?: BrandClipsConfig): Promise<Episode> {
  await mkdir(path.join(project.root(), "public", "exports"), { recursive: true });
  await copyFile(path.join(FIXTURES, "video-only.mp4"), path.join(project.root(), "public", "exports", `${id}.mp4`));
  const content = episode({ id, scenes: [scene(`${id}-a`, 0), scene(`${id}-b`, 1)], ...(brandClips ? { brandClips } : {}) });
  await createEpisode(content);
  await markEpisodeExported(content, `/exports/${id}.mp4?v=1`);
  const stored = await requireEpisode(id);
  expect(stored.status).toBe("exported");
  return stored;
}

describe("Intro/Outro σε ολοκληρωμένο έργο", () => {
  it("αλλαγή σε Exported επεισόδιο: θέλει νέο Export· η επαναφορά το ξανακάνει Exported", async () => {
    const stored = await exportedEpisode("ep-clipdone");
    const edited = await put(episodeReducer(stored, { type: "set-brand-clip", kind: "intro", value: true }));
    expect(edited.brandClips).toEqual({ intro: true });
    expect(edited.status).toBe("draft");
    expect(edited.exportedVideoUrl).toBe(stored.exportedVideoUrl);
    const reverted = await put(episodeReducer(edited, { type: "set-brand-clip", kind: "intro", value: undefined }));
    expect(reverted.status).toBe("exported");
  });
});

describe("Φάκελος Έργου με Intro/Outro", () => {
  const zipOf = async (id: string) =>
    new Uint8Array(await (await packageGET(localRequest(`/api/projects/${id}/package`), context(id))).arrayBuffer());
  const manifestOf = (data: Uint8Array) => {
    const [, json] = [...readZip(data)].find(([name]) => name.endsWith("project.json"))!;
    return JSON.parse(new TextDecoder().decode(json)) as ProjectManifest;
  };
  const importZip = async (data: Uint8Array) => {
    const form = new FormData();
    form.append("file", new File([data as Uint8Array<ArrayBuffer>], "p.zip"));
    const response = await importPOST(localRequest("/api/projects/import", { method: "POST", body: form }));
    return { status: response.status, episode: ((await response.json()) as { episode: Episode }).episode };
  };
  const manifestZip = (manifest: unknown) =>
    createZip([{ name: "project.json", data: new TextEncoder().encode(JSON.stringify(manifest)) }]);

  it("project.json κρατά τις επιλογές· η εισαγωγή τις επαναφέρει", async () => {
    const stored = await exportedEpisode("ep-clippack", { intro: true, outro: false });
    const manifest = manifestOf(await zipOf(stored.id));
    expect(manifest.episode.brandClips).toEqual({ intro: true, outro: false });
    expect(manifest.brandClips).toEqual({
      episode: { intro: true, outro: false },
      resolved: { intro: true, outro: false },
      expectedFiles: ["public/assets/brand/intro.mp4"],
    });
    // Τα MP4 του brand δεν μπαίνουν στον φάκελο.
    expect(manifest.files.some((file) => file.path.includes("brand"))).toBe(false);

    const imported = await importZip(await zipOf(stored.id));
    expect(imported.status).toBe(201);
    expect(imported.episode.id).not.toBe(stored.id);
    expect(imported.episode.brandClips).toEqual({ intro: true, outro: false });
  });

  it("χωρίς επιλογή: κανένα πεδίο στο επεισόδιο, σύνοψη «όχι»", async () => {
    const stored = await exportedEpisode("ep-clipnone");
    const manifest = manifestOf(await zipOf(stored.id));
    expect(manifest.episode).not.toHaveProperty("brandClips");
    expect(manifest.brandClips).toEqual({
      episode: null,
      resolved: { intro: false, outro: false },
      expectedFiles: [],
    });
  });

  it("παλιός φάκελος χωρίς brandClips ανοίγει όπως πάντα· άγνωστη τιμή δεν σταματά την εισαγωγή", async () => {
    const legacy = await importZip(
      manifestZip({
        format: PROJECT_FORMAT,
        schemaVersion: 1,
        episode: { title: "Παλιό", presetId: PRESET.id, scenes: [scene("old1", 0)] },
      }),
    );
    expect(legacy.status).toBe(201);
    expect(legacy.episode).not.toHaveProperty("brandClips");

    const future = await importZip(
      manifestZip({
        format: PROJECT_FORMAT,
        schemaVersion: 1,
        brandClips: { something: "new" },
        episode: {
          title: "Νεότερο",
          presetId: PRESET.id,
          brandClips: { intro: "always", outro: true },
          scenes: [scene("new1", 0)],
        },
      }),
    );
    expect(future.status).toBe(201);
    expect(future.episode.brandClips).toEqual({ outro: true });
  });
});

// --- UI

describe("UI Intro & Outro", () => {
  const render = (ep: Episode, preset: ChannelPreset, statuses: BrandClipStatuses | null) =>
    renderToStaticMarkup(
      createElement(BrandClipsPanel, { episode: ep, preset, statuses, onRefresh: () => undefined, dispatch: () => undefined }),
    );

  it("δείχνει την προεπιλογή του καναλιού και τη διάρκεια των αρχείων που υπάρχουν", () => {
    const html = render(episode(), withChannel({ intro: true }), AVAILABLE);
    expect(html).toContain("Όπως το κανάλι (ναι)");
    expect(html).toContain("Όπως το κανάλι (όχι)");
    expect(html).toContain('data-brand-clip-file="intro"');
    expect(html).toContain("intro.mp4 · 2,5 δλ");
    expect(html).not.toContain("data-brand-clip-missing");
  });

  it("ενεργό clip χωρίς αρχείο: σαφής προειδοποίηση ότι παραλείπεται", () => {
    const html = render(episode({ brandClips: { intro: true } }), PRESET, MISSING);
    expect(html).toMatch(/role="alert" data-brand-clip-missing="intro"/);
    expect(html).toContain("Το βίντεο βγαίνει χωρίς αυτό.");
    // Το outro δεν είναι ενεργό: απλή ένδειξη, χωρίς alert.
    expect(html).not.toMatch(/role="alert" data-brand-clip-missing="outro"/);
    expect(html).toContain('data-brand-clip-missing="outro"');
  });

  it("πριν τον έλεγχο του δίσκου δεν δείχνει λάθος κατάσταση", () => {
    const html = render(episode({ brandClips: { intro: true } }), PRESET, null);
    expect(html).toContain("Έλεγχος αρχείου…");
    expect(html).not.toContain("data-brand-clip-missing");
  });
});
