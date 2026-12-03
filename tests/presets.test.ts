import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, POST, PUT } from "@/app/api/presets/route";
import { POST as splitPOST } from "@/app/api/script/split/route";
import { applyPronunciationDictionary } from "@/lib/pronunciation";
import {
  channelPresetSchema,
  contrastRatio,
  type PresetInput,
} from "@/lib/preset-schema";
import { BUILT_IN_PRESETS, getPreset } from "@/presets";
import { requirePreset, resolvePreset } from "@/server/presets-store";
import type { ChannelPreset } from "@/types/episode";
import type { PronunciationRule } from "@/types/pronunciation";
import { foreignRequests, localRequest, setupTempProject } from "./helpers";

const project = setupTempProject();
const storeFile = () => path.join(project.root(), "data", "presets.json");

describe("gastronomy-16-9", () => {
  const preset = getPreset("gastronomy-16-9");

  it("16:9, 1920x1080, 30fps, μεσογειακή παλέτα και σωστές γραμματοσειρές", () => {
    expect(preset).toMatchObject({
      id: "gastronomy-16-9",
      name: "Ελληνική Γαστρονομία & Παραδοσιακές Συνταγές",
      aspectRatio: "16:9",
      width: 1920,
      height: 1080,
      fps: 30,
      placeholderMotif: "kitchen",
      theme: {
        backgroundColor: "#14110F",
        accentColor: "#D97706",
        fontFamily: "Noto Sans",
        titleFontFamily: "Noto Serif Display",
      },
    });
    expect(
      contrastRatio(preset.theme.primaryColor, preset.theme.backgroundColor),
    ).toBeGreaterThan(7);
  });

  it("έχει το ζητούμενο Midjourney στυλ και τη δομή συνταγής στην persona", () => {
    expect(preset.midjourneyStyleSuffix).toBe(
      "editorial food photography, natural morning window light, rustic Mediterranean ceramic tableware, shallow depth of field, authentic textures, slight steam, shot on 50mm lens, unretouched editorial look, no text --ar 16:9",
    );
    for (const part of [
      "Hook",
      "τόπος προέλευσης",
      "Κάρτα υλικών",
      "3-4 κομβικά στάδια",
      "Μυστικό επιτυχίας",
      "σερβίρισμα",
    ]) {
      expect(preset.scriptPersona).toContain(part);
    }
    expect(preset.musicMoodTag).toBeTruthy();
  });

  it("το λεξικό διαβάζει σωστά τις μαγειρικές συντομογραφίες", async () => {
    const { rules } = JSON.parse(
      await readFile(
        path.join(import.meta.dirname, "..", "data", "pronunciations.json"),
        "utf8",
      ),
    ) as { rules: PronunciationRule[] };
    // Οι 8 αρχικοί όροι μένουν.
    for (const term of [
      "ChatGPT",
      "AI",
      "YouTube",
      "TikTok",
      "1453",
      "π.Χ.",
      "μ.Χ.",
      "κ.λπ.",
    ]) {
      expect(rules.some((r) => r.term === term)).toBe(true);
    }
    const spoken = applyPronunciationDictionary(
      "Βάζουμε 500 γρ. αλεύρι, 2 κ.σ. λάδι, 1 κ.γ. αλάτι, 250ml νερό και ψήνουμε στους 180°C.",
      rules,
    );
    expect(spoken).toBe(
      "Βάζουμε 500 γραμμάρια αλεύρι, 2 κουταλιές της σούπας λάδι, 1 κουταλάκια του γλυκού αλάτι, 250 χιλιοστόλιτρα νερό και ψήνουμε στους 180 βαθμούς Κελσίου.",
    );
    // Και κολλητά στον αριθμό, όπως γράφονται συχνά οι συνταγές.
    expect(applyPronunciationDictionary("200γρ. ζάχαρη", rules)).toBe(
      "200 γραμμάρια ζάχαρη",
    );
    // Όχι μέσα σε άλλες λέξεις.
    expect(
      applyPronunciationDictionary("Το html και το αγρ. κτήμα", rules),
    ).toBe("Το html και το αγρ. κτήμα");
  });
});

describe("έτοιμα presets", () => {
  it("είναι 4 και περνούν όλα το schema", () => {
    expect(BUILT_IN_PRESETS.map((p) => p.id)).toEqual([
      "history-16-9",
      "kids-16-9",
      "explainer-shorts-9-16",
      "gastronomy-16-9",
    ]);
    for (const preset of BUILT_IN_PRESETS) {
      expect(channelPresetSchema.safeParse(preset).success, preset.id).toBe(
        true,
      );
    }
  });

  it("έχουν style suffix με τις σωστές αναλογίες, persona και music mood", () => {
    for (const preset of BUILT_IN_PRESETS) {
      expect(preset.midjourneyStyleSuffix, preset.id).toContain(
        `--ar ${preset.aspectRatio}`,
      );
      expect(preset.scriptPersona?.length, preset.id).toBeGreaterThan(50);
      expect(preset.musicMoodTag, preset.id).toBeTruthy();
    }
  });
});

describe("/api/presets (custom presets)", () => {
  afterEach(() => vi.unstubAllEnvs());

  const base = getPreset("gastronomy-16-9");
  const input: PresetInput = {
    name: "Κρητική κουζίνα",
    description: "Συνταγές από την Κρήτη",
    aspectRatio: "16:9",
    theme: { ...base.theme, accentColor: "#B45309" },
    defaultMotion: "zoom-in",
    placeholderMotif: "kitchen",
    midjourneyStyleSuffix: "cretan village kitchen, warm light --ar 16:9",
    scriptPersona: "Ζεστός αφηγητής",
    musicMoodTag: "cretan lyra",
    defaultVoiceId: "abc123XYZ",
    basedOn: "gastronomy-16-9",
  };
  const create = (json: unknown) =>
    POST(localRequest("/api/presets", { method: "POST", json }));
  const list = async () =>
    (
      (await (await GET(localRequest("/api/presets"))).json()) as {
        presets: ChannelPreset[];
      }
    ).presets;

  let created: ChannelPreset;

  it("POST (duplicate) φτιάχνει custom preset με διαστάσεις από τις αναλογίες", async () => {
    const response = await create(input);
    expect(response.status).toBe(201);
    created = ((await response.json()) as { preset: ChannelPreset }).preset;
    expect(created.id).toMatch(/^custom-[0-9a-f]{8}$/);
    expect(created).toMatchObject({
      ...input,
      width: 1920,
      height: 1080,
      fps: 30,
    });
    expect(await readFile(storeFile(), "utf8")).toContain("Κρητική κουζίνα");
  });

  it("GET: πρώτα τα έτοιμα, μετά τα custom", async () => {
    const presets = await list();
    expect(presets.slice(0, 4).map((p) => p.id)).toEqual(
      BUILT_IN_PRESETS.map((p) => p.id),
    );
    expect(presets.at(-1)?.id).toBe(created.id);
  });

  it("PUT αλλάζει custom preset· οι διαστάσεις ακολουθούν τις αναλογίες", async () => {
    const response = await PUT(
      localRequest("/api/presets", {
        method: "PUT",
        json: {
          ...input,
          id: created.id,
          aspectRatio: "9:16",
          name: "Κρητική κουζίνα Shorts",
        },
      }),
    );
    expect(response.status).toBe(200);
    const updated = await resolvePreset(created.id);
    expect(updated).toMatchObject({
      name: "Κρητική κουζίνα Shorts",
      width: 1080,
      height: 1920,
    });
  });

  it("τα έτοιμα presets δεν αλλάζουν ούτε διαγράφονται (403)", async () => {
    const put = await PUT(
      localRequest("/api/presets", {
        method: "PUT",
        json: { ...input, id: "history-16-9" },
      }),
    );
    expect(put.status).toBe(403);
    const del = await DELETE(
      localRequest("/api/presets?id=history-16-9", { method: "DELETE" }),
    );
    expect(del.status).toBe(403);
    expect(getPreset("history-16-9").name).toBe("Ελληνική Ιστορία & Μυθολογία");
  });

  it("PUT/DELETE σε custom που δεν υπάρχει: 404", async () => {
    const put = await PUT(
      localRequest("/api/presets", {
        method: "PUT",
        json: { ...input, id: "custom-00000000" },
      }),
    );
    expect(put.status).toBe(404);
  });

  it.each([
    ["κενό όνομα", { ...input, name: "  " }],
    ["πολύ μεγάλο όνομα", { ...input, name: "α".repeat(81) }],
    [
      "λάθος χρώμα",
      { ...input, theme: { ...input.theme, primaryColor: "red" } },
    ],
    [
      "άγνωστη γραμματοσειρά",
      { ...input, theme: { ...input.theme, fontFamily: "Comic Sans" } },
    ],
    ["άγνωστες αναλογίες", { ...input, aspectRatio: "4:3" }],
    ["voice ID με σύμβολα", { ...input, defaultVoiceId: "../../voice" }],
    ["τεράστια persona", { ...input, scriptPersona: "α".repeat(2001) }],
  ])("απορρίπτει %s με 400", async (_label, json) => {
    expect((await create(json)).status).toBe(400);
  });

  it("το Script → Σκηνές δέχεται custom preset και απορρίπτει ανύπαρκτο", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    const split = (presetId: string) =>
      splitPOST(
        localRequest("/api/script/split", {
          method: "POST",
          json: { rawScript: "Μια πρόταση. Και άλλη μία.", presetId },
        }),
      );
    expect((await split(created.id)).status).toBe(200);
    const missing = await split("custom-deadbeef");
    expect(missing.status).toBe(400);
    expect(((await missing.json()) as { error: string }).error).toContain(
      "δεν υπάρχει",
    );
  });

  it("DELETE σβήνει custom preset", async () => {
    const response = await DELETE(
      localRequest(`/api/presets?id=${created.id}`, { method: "DELETE" }),
    );
    expect(response.status).toBe(200);
    expect(await resolvePreset(created.id)).toBeNull();
    await expect(requirePreset(created.id)).rejects.toThrow(/δεν υπάρχει/);
  });

  it.each(foreignRequests("/api/presets", { method: "POST", json: input }))(
    "απορρίπτει αίτημα από %s με 403",
    async (_label, request) => {
      expect((await POST(request())).status).toBe(403);
    },
  );

  it("χαλασμένο data/presets.json: 500 και δεν σβήνεται από νέα εγγραφή", async () => {
    await writeFile(storeFile(), "{ όχι json", "utf8");
    expect((await GET(localRequest("/api/presets"))).status).toBe(500);
    expect((await create(input)).status).toBe(500);
    expect(await readFile(storeFile(), "utf8")).toBe("{ όχι json");
    // Τα έτοιμα presets δουλεύουν πάντα, ακόμη κι αν το αρχείο είναι χαλασμένο.
    expect(await resolvePreset("kids-16-9")).not.toBeNull();
  });
});
