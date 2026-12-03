import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/episode/generate/route";
import {
  buildMasterPrompt,
  getEpisodePackJsonSchema,
  normalizeEpisodePack,
  parsePackJson,
  withStyleSuffix,
  type EpisodePack,
} from "@/lib/episode-pack";
import { collectImagePrompts, getScenesNeedingAudio } from "@/lib/scene";
import { getPreset } from "@/presets";
import type { Scene } from "@/types/episode";
import type { PronunciationRule } from "@/types/pronunciation";
import {
  claudeStream,
  foreignRequests,
  localRequest,
  setupTempProject,
  stubFetch,
} from "./helpers";

setupTempProject();

const gastronomy = getPreset("gastronomy-16-9");
const history = getPreset("history-16-9");
const RULES: PronunciationRule[] = [
  {
    id: "r1",
    term: "γρ.",
    spokenForm: "γραμμάρια",
    caseSensitive: false,
    wholeWord: true,
  },
  {
    id: "r2",
    term: "°C",
    spokenForm: "βαθμούς Κελσίου",
    caseSensitive: true,
    wholeWord: true,
  },
];

/** Ένα πλήρες pack όπως το επιστρέφει το LLM (strict schema). */
const PACK = {
  title: "Γεμιστά της Νάξου",
  scenes: [
    {
      title: "Η αυλή της γιαγιάς",
      narrationText:
        "Στη Νάξο, τα γεμιστά ψήνονται τις Κυριακές του καλοκαιριού.",
      ttsText: "Στη Νάξο, τα γεμιστά ψήνονται… τις Κυριακές του καλοκαιριού.",
      imagePrompt:
        "stone courtyard in Naxos with a tray of stuffed tomatoes --ar 4:3 --v 6",
      motionType: "zoom-in",
      overlayCard: {
        type: "title-card",
        heading: "Γεμιστά της Νάξου",
        subheading: "Κυκλάδες",
        items: [],
      },
    },
    {
      title: "Τα υλικά",
      narrationText: "Χρειάζεσαι 500 γρ. ρύζι και φρέσκα μυρωδικά.",
      ttsText: "",
      imagePrompt: "flat lay of rice, herbs and tomatoes on a wooden table",
      motionType: "pan-left",
      overlayCard: {
        type: "ingredients",
        heading: "Υλικά",
        subheading: "",
        items: ["  8 ντομάτες ", "", "500 γρ. ρύζι"],
      },
    },
    {
      title: "Ψήσιμο",
      narrationText: "Ψήνουμε στους 180°C για μία ώρα.",
      ttsText: "Ψήνουμε στους 180°C για μία ώρα.",
      imagePrompt: "stuffed tomatoes in the oven, golden",
      motionType: "zoom-out",
      overlayCard: {
        type: "step-badge",
        heading: "Βήμα 3",
        subheading: "180°C • 60'",
        items: [],
      },
    },
  ],
  seo: {
    youtubeTitles: [
      "Γεμιστά της Νάξου: η συνταγή της γιαγιάς",
      "x".repeat(150),
    ],
    description: "Η αυθεντική συνταγή.\n\n#γεμιστά",
    tags: [
      "γεμιστά",
      "#Γεμιστά",
      "συνταγή",
      "greek food",
      ...Array.from({ length: 60 }, (_, i) => `tag ${i} ${"y".repeat(20)}`),
    ],
    thumbnailPrompt: "close-up of a stuffed tomato, steam",
    blogArticleMarkdown: "# Γεμιστά\n\n## Υλικά\n- 500 γρ. ρύζι",
  },
};

describe("normalizeEpisodePack", () => {
  const pack = normalizeEpisodePack(PACK, gastronomy, RULES);

  it("κρατά τίτλο, σκηνές και αφήγηση", () => {
    expect(pack.title).toBe("Γεμιστά της Νάξου");
    expect(pack.scenes).toHaveLength(3);
    expect(pack.scenes[1].narrationText).toBe(
      "Χρειάζεσαι 500 γρ. ρύζι και φρέσκα μυρωδικά.",
    );
  });

  it("περνά το ttsText από το λεξικό, με fallback στους υπότιτλους", () => {
    // Κενό ttsText -> narration, και «500 γρ.» -> «500 γραμμάρια».
    expect(pack.scenes[1].ttsText).toBe(
      "Χρειάζεσαι 500 γραμμάρια ρύζι και φρέσκα μυρωδικά.",
    );
    expect(pack.scenes[2].ttsText).toBe(
      "Ψήνουμε στους 180 βαθμούς Κελσίου για μία ώρα.",
    );
    // Οι υπότιτλοι μένουν όπως γράφτηκαν.
    expect(pack.scenes[2].narrationText).toContain("180°C");
  });

  it("βάζει το στυλ του καναλιού μία φορά και αφαιρεί τις παραμέτρους του LLM", () => {
    const prompt = pack.scenes[0].imagePrompt;
    expect(prompt.startsWith("stone courtyard in Naxos")).toBe(true);
    expect(prompt.endsWith(gastronomy.midjourneyStyleSuffix!)).toBe(true);
    expect(prompt).not.toContain("--ar 4:3");
    expect(prompt).not.toContain("--v 6");
    expect(prompt.match(/--ar/g)).toHaveLength(1);
    // Ήδη με στυλ: δεν ξαναμπαίνει.
    expect(withStyleSuffix(prompt, gastronomy.midjourneyStyleSuffix)).toBe(
      prompt,
    );
  });

  it("καθαρίζει τις κάρτες", () => {
    expect(pack.scenes[0].overlayCard).toEqual({
      type: "title-card",
      heading: "Γεμιστά της Νάξου",
      subheading: "Κυκλάδες",
    });
    expect(pack.scenes[1].overlayCard?.items).toEqual([
      "8 ντομάτες",
      "500 γρ. ρύζι",
    ]);
    expect(pack.scenes[2].overlayCard).toMatchObject({
      type: "step-badge",
      heading: "Βήμα 3",
    });
  });

  it("κρατά τα SEO στα όρια του YouTube", () => {
    expect(pack.seo.youtubeTitles[1]).toHaveLength(100);
    const tagChars = pack.seo.tags.reduce((n, t) => n + t.length + 1, 0);
    expect(tagChars).toBeLessThanOrEqual(501);
    // Διπλά tags (με ή χωρίς # και κεφαλαία) μένουν μία φορά.
    expect(
      pack.seo.tags.filter((t) => t.toLowerCase() === "γεμιστά"),
    ).toHaveLength(1);
    expect(
      pack.seo.thumbnailPrompt.endsWith(gastronomy.midjourneyStyleSuffix!),
    ).toBe(true);
    expect(pack.seo.blogArticleMarkdown).toContain("## Υλικά");
  });

  it("δέχεται ελλιπές JSON από chat: χωρίς SEO, άγνωστη κίνηση ή κάρτα", () => {
    const loose = normalizeEpisodePack(
      {
        title: "Τίτλος",
        scenes: [
          { narrationText: "Πρώτη σκηνή.", motionType: "spin" },
          {
            narrationText: "Δεύτερη σκηνή.",
            overlayCard: { type: "hologram", heading: "x" },
          },
          { narrationText: "   " },
        ],
      },
      history,
      [],
    );
    expect(loose.scenes).toHaveLength(2);
    expect(loose.scenes.map((s) => s.motionType)).toEqual([
      "zoom-in",
      "pan-right",
    ]);
    expect(loose.scenes[1].overlayCard).toBeUndefined();
    expect(loose.scenes[0].title).toBe("Πρώτη σκηνή");
    expect(loose.seo).toEqual({
      youtubeTitles: [],
      description: "",
      tags: [],
      thumbnailPrompt: history.midjourneyStyleSuffix,
    });
  });

  it("απορρίπτει επεισόδιο χωρίς σκηνές με καθαρό μήνυμα", () => {
    expect(() =>
      normalizeEpisodePack({ title: "x", scenes: [] }, history, []),
    ).toThrow(/σκηνές/);
    expect(() => normalizeEpisodePack({ title: "x" }, history, [])).toThrow(
      /scenes/,
    );
  });
});

describe("parsePackJson", () => {
  it("διαβάζει JSON μέσα σε ```json fence και με κείμενο γύρω του", () => {
    const raw =
      'Ορίστε το επεισόδιο:\n```json\n{"title": "Τ", "scenes": []}\n```\nΚαλή επιτυχία!';
    expect(parsePackJson(raw)).toEqual({ title: "Τ", scenes: [] });
  });

  it("δίνει ελληνικό μήνυμα για κομμένο ή ανύπαρκτο JSON", () => {
    expect(() => parsePackJson('{"title": "Τ", "scenes": [')).toThrow(
      /Δεν βρέθηκε JSON|κόπηκε/,
    );
    expect(() => parsePackJson('{"title": "Τ", "scenes": [}')).toThrow(
      /κόπηκε/,
    );
    expect(() => parsePackJson("καθόλου json")).toThrow(/Δεν βρέθηκε JSON/);
  });
});

describe("Master Prompt", () => {
  it("περιέχει ιδέα, persona, αριθμό σκηνών και αυστηρό JSON Schema", () => {
    const prompt = buildMasterPrompt({
      idea: "Γεμιστά της Νάξου",
      preset: gastronomy,
      sceneCount: 7,
    });
    expect(prompt).toContain("Γεμιστά της Νάξου");
    expect(prompt).toContain("Exactly 7 scenes");
    expect(prompt).toContain(gastronomy.scriptPersona!.slice(0, 40));
    expect(prompt).toContain('"ingredients"');
    expect(prompt).toContain("Βήμα N");
    expect(prompt).toContain("## Υλικά");
    expect(prompt).toContain('"additionalProperties": false');
  });

  it("δεν ζητά κάρτα υλικών σε κανάλι που δεν είναι συνταγές", () => {
    const prompt = buildMasterPrompt({
      idea: "Ίκαρος",
      preset: history,
      sceneCount: 5,
    });
    expect(prompt).not.toContain('uses "ingredients"');
  });

  it("το JSON Schema είναι strict και χωρίς $schema", () => {
    const schema = getEpisodePackJsonSchema() as {
      $schema?: string;
      required: string[];
      additionalProperties: boolean;
    };
    expect(schema.$schema).toBeUndefined();
    expect(schema.required).toEqual(["title", "scenes", "seo"]);
    expect(schema.additionalProperties).toBe(false);
  });
});

describe("Batch audio: ποιες σκηνές χρειάζονται ήχο", () => {
  const base: Omit<Scene, "id" | "order"> = {
    narrationText: "Ένα 500 γρ. κείμενο.",
    ttsText: "",
    imageUrl: "",
    motionType: "zoom-in",
    durationInSeconds: 3,
  };
  const withAudio = (sourceText: string): Partial<Scene> => ({
    audioUrl: "/audio/x.wav",
    audioMeta: { durationInSeconds: 2, sourceText, provider: "placeholder" },
  });
  const scenes: Scene[] = [
    { ...base, id: "missing", order: 0 },
    {
      ...base,
      id: "ready",
      order: 1,
      ...withAudio("Ένα 500 γραμμάρια κείμενο."),
    },
    { ...base, id: "stale-text", order: 2, ...withAudio("Παλιό κείμενο.") },
    // Ηχογραφήθηκε πριν μπει ο κανόνας «γρ.» στο λεξικό.
    {
      ...base,
      id: "stale-dictionary",
      order: 3,
      ...withAudio("Ένα 500 γρ. κείμενο."),
    },
    { ...base, id: "empty", order: 4, narrationText: "  " },
  ];

  it("παίρνει χωρίς ήχο και ξεπερασμένο (κείμενο ή λεξικό), όχι έτοιμο ή κενό", () => {
    expect(getScenesNeedingAudio(scenes, RULES).map((s) => s.id)).toEqual([
      "missing",
      "stale-text",
      "stale-dictionary",
    ]);
  });

  it("collectImagePrompts: αριθμημένα, με τίτλο, μόνο όσα υπάρχουν", () => {
    const text = collectImagePrompts([
      { ...base, id: "a", order: 0, title: "Αυλή", imagePrompt: "courtyard" },
      { ...base, id: "b", order: 1 },
      { ...base, id: "c", order: 2, imagePrompt: " oven " },
    ]);
    expect(text).toBe("#1 Αυλή\ncourtyard\n\n#3 Σκηνή 3\noven");
  });
});

describe("/api/episode/generate", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  const noKeys = () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
  };
  const generate = async (json: unknown) => {
    const response = await POST(
      localRequest("/api/episode/generate", { method: "POST", json }),
    );
    return {
      status: response.status,
      body: (await response.json()) as {
        pack: EpisodePack;
        provider: string;
        model: string;
        error?: string;
      },
    };
  };
  const body = {
    idea: "Γεμιστά της Νάξου",
    presetId: "gastronomy-16-9",
    sceneCount: 3,
  };

  it("GET: ποιο LLM είναι διαθέσιμο", async () => {
    noKeys();
    expect(
      await (await GET(localRequest("/api/episode/generate"))).json(),
    ).toEqual({ provider: null });
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    expect(
      await (await GET(localRequest("/api/episode/generate"))).json(),
    ).toEqual({
      provider: "anthropic",
      model: "claude-opus-5-5",
    });
  });

  it("χωρίς κλειδί: 400 που παραπέμπει στο Master Prompt", async () => {
    noKeys();
    const { status, body: result } = await generate(body);
    expect(status).toBe(400);
    expect(result.error).toContain("Master Prompt");
  });

  it("με Claude: structured output, effort medium, fallback, και κανονικοποιημένο pack", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    const calls = stubFetch(() => claudeStream(JSON.stringify(PACK)));
    const { status, body: result } = await generate(body);
    expect(status).toBe(200);
    expect(result.provider).toBe("anthropic");
    expect(result.pack.scenes).toHaveLength(3);
    expect(result.pack.scenes[1].ttsText).toContain("500 γραμμάρια");
    expect(
      result.pack.scenes[0].imagePrompt.endsWith(
        gastronomy.midjourneyStyleSuffix!,
      ),
    ).toBe(true);
    const [call] = calls;
    expect(call.headers.get("anthropic-beta")).toContain(
      "server-side-fallback-2026-07-01",
    );
    expect(call.body).toMatchObject({
      model: "claude-opus-5-5",
      stream: true,
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema" } },
    });
    expect(JSON.stringify(call.body.system)).toContain(gastronomy.name);
  });

  it("άρνηση του Claude: 502 με καθαρό μήνυμα", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    stubFetch(() => claudeStream("", "refusal"));
    const { status, body: result } = await generate(body);
    expect(status).toBe(502);
    expect(result.error).toContain("αρνήθηκε");
    expect(result.error).toContain("Master Prompt");
  });

  it("με μόνο OpenAI: strict JSON schema", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "sk-openai-test");
    const calls = stubFetch(() =>
      Response.json({
        choices: [
          { finish_reason: "stop", message: { content: JSON.stringify(PACK) } },
        ],
      }),
    );
    const { status, body: result } = await generate(body);
    expect(status).toBe(200);
    expect(result.provider).toBe("openai");
    expect(calls[0].body).toMatchObject({
      response_format: {
        type: "json_schema",
        json_schema: { name: "episode_pack", strict: true },
      },
    });
  });

  it.each([
    ["κενή ιδέα", { ...body, idea: " " }],
    ["πάρα πολλές σκηνές", { ...body, sceneCount: 50 }],
    ["μη έγκυρο preset", { ...body, presetId: "../x" }],
    ["preset που δεν υπάρχει", { ...body, presetId: "custom-nothere" }],
  ])("απορρίπτει %s με 400", async (_label, json) => {
    noKeys();
    expect((await generate(json)).status).toBe(400);
  });

  it.each(
    foreignRequests("/api/episode/generate", { method: "POST", json: body }),
  )("απορρίπτει αίτημα από %s με 403", async (_label, request) => {
    expect((await POST(request())).status).toBe(403);
  });
});
