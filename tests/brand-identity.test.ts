import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GET as MEDIA } from "@/app/api/media/[folder]/[file]/route";
import { POST as UPLOAD_LOGO } from "@/app/api/presets/logo/route";
import { DELETE, POST, PUT } from "@/app/api/presets/route";
import { buildEpisodePackPrompt } from "@/lib/episode-pack";
import {
  DEFAULT_LOGO_OPACITY,
  getChannelLogo,
  getLogoHiddenRanges,
  getLogoVisibility,
} from "@/lib/episode-look";
import { episodeSchema } from "@/lib/episode-schema";
import {
  normalizeOverlayCard,
  OVERLAY_CARD_LABELS,
  OVERLAY_CARD_TYPES,
  OVERLAY_TYPES,
} from "@/lib/overlay";
import { presetInputSchema, type PresetInput } from "@/lib/preset-schema";
import { buildTimeline } from "@/lib/timing";
import { getPreset } from "@/presets";
import { OverlayCardView } from "@/remotion/SceneOverlayCard";
import { ChannelChromeView, getLogoHeight } from "@/remotion/VisualEffectsOverlay";
import { checkSvgLogo, withRenderableLogo } from "@/server/logo";
import type { ChannelPreset, LogoPosition, Scene } from "@/types/episode";
import { foreignRequests, localRequest, setupTempProject } from "./helpers";

const project = setupTempProject();
const FPS = 30;
const base = getPreset("gastronomy-16-9");
const shorts = getPreset("explainer-shorts-9-16");
const assetPath = (url: string) =>
  path.join(project.root(), "public", "assets", url.split("?")[0].slice("/assets/".length));
const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );

const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(64, 1)]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x40, 0, 0, 0]),
  Buffer.from("WEBPVP8 "),
  Buffer.alloc(56, 2),
]);
const SAFE_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Λογότυπο καναλιού -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 120 40">
  <defs><linearGradient id="g"><stop offset="0" stop-color="#D4A24C"/></linearGradient></defs>
  <rect width="120" height="40" rx="8" fill="url(#g)"/>
  <use xlink:href="#g"/>
  <image href="data:image/png;base64,iVBORw0KGgo=" width="10" height="10"/>
  <text x="10" y="28" style="font-weight:700">Κουζίνα</text>
</svg>`;

async function upload(data: Buffer | string | null, type = "image/png", name = "logo.png") {
  const form = new FormData();
  if (data !== null) {
    const bytes = typeof data === "string" ? Buffer.from(data) : data;
    form.set("file", new Blob([new Uint8Array(bytes)], { type }), name);
  }
  const response = await UPLOAD_LOGO(
    localRequest("/api/presets/logo", { method: "POST", body: form }),
  );
  return {
    status: response.status,
    body: (await response.json()) as { logoUrl?: string; error?: string },
  };
}

describe("upload λογοτύπου (/api/presets/logo)", () => {
  it.each([
    ["PNG", PNG, "png"],
    ["WebP", WEBP, "webp"],
    ["SVG", SAFE_SVG, "svg"],
  ] as const)("%s: 201, τυχαίο όνομα στο /assets/logo-…, ίδια bytes", async (_label, data, extension) => {
    const { status, body } = await upload(data);
    expect(status).toBe(201);
    expect(body.logoUrl).toMatch(new RegExp(`^/assets/logo-[0-9a-f]{16}\\.${extension}\\?v=\\d+$`));
    const saved = await readFile(assetPath(body.logoUrl!));
    expect(saved.equals(typeof data === "string" ? Buffer.from(data) : data)).toBe(true);
  });

  it("ο τύπος κρίνεται από τα bytes: JPEG ή κείμενο με όνομα .png απορρίπτονται (415)", async () => {
    expect((await upload(await readFile(path.join(import.meta.dirname, "fixtures", "thumb-640x360.jpg")))).status).toBe(415);
    expect((await upload("hello, not an image", "image/png")).status).toBe(415);
  });

  it.each([
    ["<script>", `<svg xmlns="http://www.w3.org/2000/svg"><script>fetch('/api/presets')</script></svg>`],
    ["onload", `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect/></svg>`],
    ["onclick με κενά", `<svg xmlns="http://www.w3.org/2000/svg"><rect onclick = "x()"/></svg>`],
    ["javascript: href", `<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect/></a></svg>`],
    ["javascript: με entities", `<svg xmlns="http://www.w3.org/2000/svg"><a xlink:href="&#106;avascript:alert(1)"><rect/></a></svg>`],
    ["foreignObject", `<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div>x</div></foreignObject></svg>`],
    ["εξωτερική εικόνα", `<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>`],
    ["εξωτερικό url()", `<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill:url(https://evil.example/a)"/></svg>`],
    ["DOCTYPE/ENTITY", `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg"/>`],
    ["animate του href", `<svg xmlns="http://www.w3.org/2000/svg"><a><animate attributeName="href" to="x"/></a></svg>`],
    ["@import", `<svg xmlns="http://www.w3.org/2000/svg"><style>@import "https://evil.example/a.css";</style></svg>`],
    ["iframe", `<svg xmlns="http://www.w3.org/2000/svg"><iframe src="x"/></svg>`],
  ])("SVG με %s: 415, δεν γράφεται αρχείο", async (_label, svg) => {
    const { status, body } = await upload(svg, "image/svg+xml", "logo.svg");
    expect(status).toBe(415);
    expect(body.error).toContain("SVG");
  });

  it("checkSvgLogo: ασφαλές SVG με #refs, url(#g) και ενσωματωμένη PNG περνά", () => {
    expect(checkSvgLogo(Buffer.from(SAFE_SVG))).toBeNull();
    expect(checkSvgLogo(Buffer.from("<html><svg/></html>"))).toBe("δεν είναι αρχείο SVG");
  });

  it("κενό 400, πάνω από 2 MB 413, χωρίς αρχείο 400", async () => {
    expect((await upload(Buffer.alloc(0))).status).toBe(400);
    expect((await upload(Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]))).status).toBe(413);
    expect((await upload(null)).status).toBe(400);
  });

  it.each(foreignRequests("/api/presets/logo", { method: "POST" }))("%s: 403", async (_label, make) => {
    expect((await UPLOAD_LOGO(make())).status).toBe(403);
  });

  it("το SVG σερβίρεται με αυστηρό CSP (χωρίς scripts)", async () => {
    const { body } = await upload(SAFE_SVG, "image/svg+xml", "logo.svg");
    const file = body.logoUrl!.split("?")[0].slice("/assets/".length);
    const response = await MEDIA(localRequest(body.logoUrl!), {
      params: Promise.resolve({ folder: "assets", file }),
    } as never);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/svg+xml");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(response.headers.get("content-security-policy")).toContain("sandbox");
  });
});

describe("λογότυπο στο custom preset", () => {
  const input = (patch: Partial<PresetInput> = {}): PresetInput => ({
    name: "Κρητική κουζίνα",
    description: "",
    aspectRatio: "16:9",
    theme: { ...base.theme },
    defaultMotion: "zoom-in",
    placeholderMotif: "kitchen",
    midjourneyStyleSuffix: "",
    scriptPersona: "",
    musicMoodTag: "",
    defaultVoiceId: undefined,
    basedOn: "gastronomy-16-9",
    ...patch,
  });
  const create = async (json: unknown) => {
    const response = await POST(localRequest("/api/presets", { method: "POST", json }));
    return { status: response.status, preset: ((await response.json()) as { preset: ChannelPreset }).preset };
  };

  it("schema: μόνο /assets/logo-…, θέσεις και αδιαφάνεια 0,2–1· τα παλιά presets χωρίς λογότυπο περνούν", () => {
    expect(presetInputSchema.safeParse(input()).success).toBe(true);
    const ok = { logoUrl: "/assets/logo-0123456789abcdef.svg?v=1", logoPosition: "bottom-right", logoOpacity: 0.5 };
    expect(presetInputSchema.safeParse(input(ok as Partial<PresetInput>)).success).toBe(true);
    for (const bad of [
      { logoUrl: "/assets/demo-ikaros-1.png" },
      { logoUrl: "https://evil.example/logo.png" },
      { logoUrl: "/assets/logo-0123456789abcdef.jpg" },
      { logoUrl: "/assets/../data/logo-0123456789abcdef.png" },
      { logoPosition: "center" },
      { logoOpacity: 0.1 },
      { logoOpacity: 1.5 },
    ]) {
      expect(presetInputSchema.safeParse(input(bad as Partial<PresetInput>)).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it("αλλαγή λογοτύπου σβήνει το παλιό αρχείο· όχι όσο το χρησιμοποιεί άλλο κανάλι· η διαγραφή καναλιού το σβήνει", async () => {
    const first = (await upload(PNG)).body.logoUrl!;
    const second = (await upload(WEBP)).body.logoUrl!;
    const a = await create(input({ logoUrl: first, logoPosition: "top-right", logoOpacity: 0.7 }));
    expect(a.status).toBe(201);
    expect(a.preset).toMatchObject({ logoUrl: first, logoPosition: "top-right", logoOpacity: 0.7 });
    const b = await create(input({ name: "Δεύτερο", logoUrl: first }));

    const put = (preset: ChannelPreset, patch: Partial<PresetInput>) =>
      PUT(localRequest("/api/presets", { method: "PUT", json: { ...preset, ...patch } }));

    // Το a αλλάζει λογότυπο, αλλά το b κρατά ακόμη το πρώτο: μένει.
    expect((await put(a.preset, { logoUrl: second })).status).toBe(200);
    expect(await exists(assetPath(first))).toBe(true);
    // Το b αφαιρεί το λογότυπο: κανείς δεν το χρησιμοποιεί πια, σβήνεται.
    expect((await put(b.preset, { logoUrl: undefined })).status).toBe(200);
    expect(await exists(assetPath(first))).toBe(false);
    // Διαγραφή του a: σβήνει και το δεύτερο λογότυπο.
    expect(await exists(assetPath(second))).toBe(true);
    expect((await DELETE(localRequest(`/api/presets?id=${a.preset.id}`, { method: "DELETE" }))).status).toBe(200);
    expect(await exists(assetPath(second))).toBe(false);
  });

  it("render: απόλυτο URL λογοτύπου· αν το αρχείο λείπει, βγαίνει χωρίς λογότυπο", async () => {
    const logoUrl = (await upload(PNG)).body.logoUrl!;
    const preset = { ...base, id: "custom-test", logoUrl };
    expect((await withRenderableLogo(preset, "http://127.0.0.1:3000")).logoUrl).toBe(
      `http://127.0.0.1:3000${logoUrl}`,
    );
    const missing = { ...preset, logoUrl: "/assets/logo-ffffffffffffffff.png" };
    expect((await withRenderableLogo(missing, "http://127.0.0.1:3000")).logoUrl).toBeUndefined();
    expect(await withRenderableLogo(base, "http://x")).toBe(base);
  });
});

// --- Λογότυπο στη σύνθεση

const LOGO = "/assets/logo-0123456789abcdef.png";
const withLogo = (preset: ChannelPreset, patch: Partial<ChannelPreset> = {}): ChannelPreset => ({
  ...preset,
  logoUrl: LOGO,
  ...patch,
});

const chrome = (
  preset: ChannelPreset,
  options: { watermarkText?: string; showProgressBar?: boolean; logoVisibility?: number } = {},
) =>
  renderToStaticMarkup(
    createElement(ChannelChromeView, {
      preset,
      frame: 30,
      totalFrames: 300,
      showProgressBar: options.showProgressBar ?? false,
      watermarkText: options.watermarkText ?? "",
      logoVisibility: options.logoVisibility,
    }),
  );

describe("λογότυπο καναλιού στο βίντεο", () => {
  it("defaults: πάνω αριστερά, 85%· η αδιαφάνεια περιορίζεται στο 0,2–1", () => {
    expect(getChannelLogo(base)).toBeNull();
    expect(getChannelLogo(withLogo(base))).toEqual({ url: LOGO, position: "top-left", opacity: DEFAULT_LOGO_OPACITY });
    expect(getChannelLogo(withLogo(base, { logoOpacity: 0 }))?.opacity).toBe(0.2);
    expect(getChannelLogo(withLogo(base, { logoOpacity: 3 }))?.opacity).toBe(1);
  });

  it("χωρίς λογότυπο, μπάρα και υδατογράφημα: τίποτα (όπως πριν)", () => {
    expect(chrome(base)).toBe("");
  });

  it.each([
    ["top-left", /top:4\.2%;left:3\.2%/],
    ["top-right", /top:4\.2%;right:3\.2%/],
    ["bottom-left", /bottom:5\.0%;left:3\.2%/],
    ["bottom-right", /bottom:5\.0%;right:3\.2%/],
  ] as [LogoPosition, RegExp][])("θέση %s στα 16:9", (position, pattern) => {
    const html = chrome(withLogo(base, { logoPosition: position, logoOpacity: 0.6 }));
    expect(html).toContain(`data-logo="${position}"`);
    expect(html).toMatch(pattern);
    expect(html).toContain('data-logo-opacity="0.600"');
    expect(html).toContain(`src="${LOGO}"`);
    expect(html).toContain(`height:${getLogoHeight(base)}px`);
  });

  it("στα 9:16 πάνω αριστερά, μακριά από τα κουμπιά της πλατφόρμας", () => {
    const html = chrome(withLogo(shorts));
    expect(html).toContain('data-logo="top-left"');
    expect(html).toMatch(/top:5\.5%;left:6%/);
  });

  it("με λογότυπο πάνω δεξιά, το υδατογράφημα μπαίνει από κάτω του", () => {
    const alone = chrome(base, { watermarkText: "@kouzina" });
    expect(alone).toMatch(/data-watermark[^>]*top:4\.2%/);
    const below = chrome(withLogo(base, { logoPosition: "top-right" }), { watermarkText: "@kouzina" });
    const top = Math.round(1080 * 0.042 + getLogoHeight(base) + 1080 * 0.014);
    expect(below).toMatch(new RegExp(`data-watermark[^>]*top:${top}(\\.\\d+)?px`));
    // Πάνω αριστερά δεν συγκρούονται: το υδατογράφημα μένει στη θέση του.
    expect(chrome(withLogo(base), { watermarkText: "@kouzina" })).toMatch(/data-watermark[^>]*top:4\.2%/);
  });

  it("κρύβεται όσο το δείχνει η κάρτα εισαγωγής, με ομαλό σβήσιμο γύρω της", () => {
    expect(chrome(withLogo(base), { logoVisibility: 0 })).not.toContain("data-logo");
    const scenes: Scene[] = [
      { id: "a", order: 0, narrationText: "", ttsText: "", imageUrl: "", motionType: "zoom-in", durationInSeconds: 3, overlayCard: { type: "intro-bumper", heading: "Γεμιστά" } },
      { id: "b", order: 1, narrationText: "", ttsText: "", imageUrl: "", motionType: "zoom-in", durationInSeconds: 3 },
    ];
    const ranges = getLogoHiddenRanges(buildTimeline(scenes, FPS));
    expect(ranges).toHaveLength(1);
    expect(ranges[0].from).toBe(0);
    const end = ranges[0].to;
    expect(getLogoVisibility(0, ranges)).toBe(0);
    expect(getLogoVisibility(end - 1, ranges)).toBe(0);
    expect(getLogoVisibility(end, ranges)).toBeCloseTo(0.1);
    expect(getLogoVisibility(end + 5, ranges)).toBeCloseTo(0.6);
    expect(getLogoVisibility(end + 20, ranges)).toBe(1);
    expect(getLogoVisibility(100, [])).toBe(1);
  });
});

// --- Κάρτα εισαγωγής

const intro = (preset: ChannelPreset, frame: number, heading = "Γεμιστά της Νάξου") =>
  renderToStaticMarkup(
    createElement(OverlayCardView, {
      card: { type: "intro-bumper", heading, subheading: "Κυκλάδες" },
      preset,
      frame,
      fps: FPS,
      durationInFrames: 150,
    }),
  );

describe("κάρτα intro-bumper", () => {
  it("νέος τύπος κάρτας· η λίστα των M3–M4 μένει ίδια", () => {
    expect(OVERLAY_TYPES).not.toContain("intro-bumper");
    expect(OVERLAY_CARD_TYPES).toEqual([...OVERLAY_TYPES, "intro-bumper"]);
    expect(Object.keys(OVERLAY_CARD_LABELS).sort()).toEqual([...OVERLAY_CARD_TYPES].sort());
  });

  it("κρατιέται και χωρίς κείμενο (το όνομα του καναλιού έρχεται από το preset)", () => {
    expect(normalizeOverlayCard({ type: "intro-bumper" })).toEqual({ type: "intro-bumper", heading: undefined, subheading: undefined });
    const episode = {
      id: "ep",
      title: "x",
      presetId: "gastronomy-16-9",
      scenes: [{ id: "s", order: 0, narrationText: "", ttsText: "", imageUrl: "", motionType: "zoom-in", durationInSeconds: 3, overlayCard: { type: "intro-bumper", heading: "Γεμιστά" } }],
    };
    expect(episodeSchema.safeParse(episode).success).toBe(true);
  });

  it("με λογότυπο: η εικόνα του, το όνομα του καναλιού, τίτλος και υπότιτλος", () => {
    const html = intro(withLogo(base, { channelName: "Κουζίνα της Γιαγιάς" }), 60);
    expect(html).toContain('data-overlay="intro-bumper"');
    expect(html).toContain("data-intro-logo");
    expect(html).toContain(`src="${LOGO}"`);
    expect(html).toContain("Κουζίνα της Γιαγιάς");
    expect(html).toContain("Γεμιστά της Νάξου");
    expect(html).toContain("Κυκλάδες");
    expect(html).not.toContain("data-intro-initials");
  });

  it("χωρίς λογότυπο: τα αρχικά του καναλιού σε κύκλο", () => {
    const html = intro(base, 60);
    expect(html).toContain("data-intro-initials");
    expect(html).not.toContain("<img");
  });

  it("ντετερμινιστική και animated: ίδιο frame ίδια εικόνα, διαφορετική στην είσοδο", () => {
    const preset = withLogo(base);
    expect(intro(preset, 3)).toBe(intro(preset, 3));
    expect(intro(preset, 3)).not.toBe(intro(preset, 60));
  });

  it("στο prompt: με λογότυπο η σκηνή 1 γίνεται intro-bumper· χωρίς, μένει title-card", () => {
    const request = { idea: "Γεμιστά", sceneCount: 5 };
    const plain = buildEpisodePackPrompt({ ...request, preset: base }).system;
    expect(plain).toContain('Scene 1 uses "title-card"');
    expect(plain).not.toContain("intro-bumper");
    const branded = buildEpisodePackPrompt({ ...request, preset: withLogo(base) }).system;
    expect(branded).toContain('Scene 1 uses "intro-bumper"');
  });
});
