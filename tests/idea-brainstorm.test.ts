import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as brainstormPOST } from "@/app/api/brainstorm/route";
import { POST as generatePOST } from "@/app/api/episode/generate/route";
import {
  BRAINSTORM_COUNT,
  detectLocalCategory,
  getBrainstormJsonSchema,
  localSuggestions,
  normalizeSuggestions,
  titleKey,
  type BrainstormResult,
} from "@/lib/brainstorm";
import {
  buildEpisodePackPrompt,
  buildMasterPrompt,
  getPromptVisualTerms,
  MAX_PACK_SCENES,
  normalizeEpisodePack,
} from "@/lib/episode-pack";
import {
  BLUEPRINTS,
  CONCRETE_BLUEPRINTS,
  defaultDurationTarget,
  describeDurationTarget,
  DURATION_TARGET_IDS,
  DURATION_TARGETS,
  formatBlueprintPrompt,
  getWordBudget,
  planBeats,
} from "@/lib/story-plan";
import { getPreset } from "@/presets";
import type { StoryBlueprint } from "@/types/episode";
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
const kids = getPreset("kids-16-9");
const myths = getPreset("myths-and-truths-9-16");
const explainers = getPreset("explainer-shorts-9-16");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const noKeys = () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  vi.stubEnv("OPENAI_API_KEY", "");
};

// --- Στόχος διάρκειας

describe("στόχος διάρκειας", () => {
  it("τέσσερις στόχοι με σκηνές 6 / 9 / 18 / 36 και ελληνικές ετικέτες", () => {
    expect(DURATION_TARGET_IDS).toEqual(["short-45s", "extended-90s", "minidoc-4m", "full-8m"]);
    expect(DURATION_TARGET_IDS.map((id) => DURATION_TARGETS[id].sceneCount)).toEqual([6, 9, 18, 36]);
    expect(describeDurationTarget("short-45s")).toBe("Short (30–45 δευτ. • ~6 σκηνές)");
    expect(describeDurationTarget("full-8m")).toBe("Full Video (8–10 λεπτά • ~36 σκηνές)");
    // Το Full Video χωρά στο όριο σκηνών.
    for (const id of DURATION_TARGET_IDS) {
      expect(DURATION_TARGETS[id].sceneCount).toBeLessThanOrEqual(MAX_PACK_SCENES);
    }
  });

  it("λέξεις: 2,5 ανά δευτερόλεπτο, μοιρασμένες στις σκηνές", () => {
    expect(getWordBudget("short-45s", 6)).toEqual({ totalMin: 75, totalMax: 113, perSceneMin: 13, perSceneMax: 19 });
    const full = getWordBudget("full-8m", 36);
    expect(full.totalMin).toBe(1200);
    expect(full.totalMax).toBe(1500);
    expect(full.perSceneMin).toBe(33);
    expect(full.perSceneMax).toBe(42);
    // Με λιγότερες σκηνές από τις προτεινόμενες, κάθε σκηνή μακραίνει.
    expect(getWordBudget("minidoc-4m", 9).perSceneMin).toBeGreaterThan(getWordBudget("minidoc-4m", 18).perSceneMin);
  });

  it("προτεινόμενη διάρκεια ανά κανάλι: 9:16 → Short, 16:9 → Extended", () => {
    expect(defaultDurationTarget(myths)).toBe("short-45s");
    expect(defaultDurationTarget(explainers)).toBe("short-45s");
    expect(defaultDurationTarget(history)).toBe("extended-90s");
    expect(defaultDurationTarget(gastronomy)).toBe("extended-90s");
  });

  it("το prompt έχει ακριβή στόχο σκηνών και λέξεων, που υπερισχύει της persona", () => {
    const prompt = buildMasterPrompt({ idea: "Το Πολυτεχνείο", preset: history, sceneCount: 18, durationTarget: "minidoc-4m" });
    expect(prompt).toContain("Exactly 18 scenes");
    expect(prompt).toContain('Target length: "Mini-Doc", 3 minutes to 5 minutes');
    expect(prompt).toContain("about 450-750 Greek words in total");
    expect(prompt).toContain("about 25-42 words");
    expect(prompt).toContain("take precedence over any length or scene count in the channel voice");
    expect(prompt).not.toContain("at most 15-20 words");
  });

  it("χωρίς στόχο: το prompt μένει όπως πριν", () => {
    const prompt = buildMasterPrompt({ idea: "Ίκαρος", preset: history, sceneCount: 5 });
    expect(prompt).toContain("at most 15-20 words");
    expect(prompt).not.toContain("Target length");
    expect(prompt).not.toContain("Narrative structure");
    expect(buildMasterPrompt({ idea: "Ίκαρος", preset: history, sceneCount: 5, blueprint: "auto", referenceText: "" })).toBe(prompt);
  });

  it("normalizeEpisodePack κρατά έως 40 σκηνές (Full Video)", () => {
    const scenes = Array.from({ length: 45 }, (_, i) => ({ narrationText: `Σκηνή ${i + 1} με λίγες λέξεις.` }));
    expect(normalizeEpisodePack({ title: "Full", scenes }, history, []).scenes).toHaveLength(MAX_PACK_SCENES);
    expect(MAX_PACK_SCENES).toBe(40);
  });
});

// --- Blueprints

describe("δομή αφήγησης (blueprint)", () => {
  it("κάθε δομή καλύπτει όλες τις σκηνές, με τη σειρά και χωρίς κενά", () => {
    for (const blueprint of CONCRETE_BLUEPRINTS) {
      for (const scenes of [3, 4, 6, 9, 18, 36]) {
        const plan = planBeats(blueprint, scenes);
        expect(plan[0].from, `${blueprint}/${scenes}`).toBe(1);
        expect(plan[plan.length - 1].to).toBe(scenes);
        for (let i = 1; i < plan.length; i++) expect(plan[i].from).toBe(plan[i - 1].to + 1);
        // Κανένα στάδιο δεν χάνεται.
        expect(plan.flatMap((entry) => entry.beats)).toEqual(BLUEPRINTS[blueprint].beats);
        for (const entry of plan) {
          for (const beat of entry.beats) {
            if (beat.maxScenes && entry.beats.length === 1) {
              expect(entry.to - entry.from + 1).toBeLessThanOrEqual(beat.maxScenes);
            }
          }
        }
      }
    }
  });

  it("παραμύθι σε 9 σκηνές: η δοκιμασία παίρνει τις περισσότερες", () => {
    const plan = planBeats("fairytale", 9);
    const sizes = Object.fromEntries(plan.map((entry) => [entry.beats[0].label, entry.to - entry.from + 1]));
    expect(sizes["Δοκιμασία"]).toBe(Math.max(...Object.values(sizes)));
    expect(sizes["Ηθικό δίδαγμα"]).toBe(1);
  });

  it("συνταγή σε 36 σκηνές: τα βήματα παίρνουν τον χώρο, τα υλικά έως 2", () => {
    const plan = planBeats("recipe-steps", 36);
    const ingredients = plan.find((entry) => entry.beats[0].label === "Υλικά")!;
    const steps = plan.find((entry) => entry.beats[0].label === "Βήματα")!;
    expect(ingredients.to - ingredients.from + 1).toBeLessThanOrEqual(2);
    expect(steps.to - steps.from + 1).toBeGreaterThanOrEqual(30);
  });

  it("λιγότερες σκηνές από στάδια: γειτονικά στάδια μοιράζονται σκηνή", () => {
    const plan = planBeats("fairytale", 3);
    expect(plan).toHaveLength(3);
    expect(plan.map((entry) => entry.beats.length).reduce((a, b) => a + b)).toBe(5);
  });

  it("auto: καμία οδηγία δομής", () => {
    expect(planBeats("auto", 9)).toEqual([]);
    expect(formatBlueprintPrompt("auto", 9)).toBe("");
    expect(formatBlueprintPrompt(undefined, 9)).toBe("");
  });

  it.each([
    ["fairytale", ["Once upon a time", "Moral", "Το δίδαγμα", "Scenes 1-2"]],
    ["myth-vs-truth", ["state the myth", "Reveal", "Η αλήθεια"]],
    ["fact-explainer", ["strongest number", "Analysis", "Ήξερες ότι;"]],
    ["recipe-steps", ["Βήμα 1, 2, 3", "Serving"]],
  ] as [StoryBlueprint, string[]][])("%s: στάδια με σκηνές και κάρτες στο prompt", (blueprint, phrases) => {
    const { system } = buildEpisodePackPrompt({ idea: "Θέμα", preset: history, sceneCount: 9, blueprint });
    expect(system).toContain(`Narrative structure: "${BLUEPRINTS[blueprint].label}"`);
    for (const phrase of phrases) expect(system, phrase).toContain(phrase);
  });

  it("recipe-steps σε κανάλι που δεν είναι συνταγές: κάρτες υλικών και «Βήμα N: …»", () => {
    const { system } = buildEpisodePackPrompt({ idea: "Κρητικός ντάκος", preset: history, sceneCount: 9, blueprint: "recipe-steps" });
    expect(system).toContain('uses "ingredients"');
    expect(system).toContain('"Βήμα N: <the action in 2-4 words>"');
    expect(system).toContain("## Υλικά");
  });

  it("άλλη δομή στη Γαστρονομία: χωρίς κάρτα υλικών και με κανονικό άρθρο", () => {
    const { system } = buildEpisodePackPrompt({ idea: "Η ιστορία της φέτας", preset: gastronomy, sceneCount: 6, blueprint: "fact-explainer" });
    expect(system).not.toContain('uses "ingredients"');
    expect(system).toContain("companion article");
  });

  it("Γαστρονομία με auto: όπως πριν (συνταγή με «Βήμα N»)", () => {
    const { system } = buildEpisodePackPrompt({ idea: "Μουσακάς", preset: gastronomy, sceneCount: 6, blueprint: "auto" });
    expect(system).toContain('uses "ingredients"');
    expect(system).toContain('heading "Βήμα N", subheading');
  });

  it("οι αυτόματες κάρτες μένουν: intro-bumper με λογότυπο, end-screen-cta στο τέλος", () => {
    const { system } = buildEpisodePackPrompt({
      idea: "Η Χιονάτη",
      preset: { ...kids, logoUrl: "/assets/logo-test.png" },
      sceneCount: 9,
      blueprint: "fairytale",
      durationTarget: "extended-90s",
    });
    expect(system).toContain('Scene 1 uses "intro-bumper"');
    expect(system).toContain('The last scene uses "end-screen-cta"');
  });
});

// --- Κείμενο αναφοράς

describe("κείμενο αναφοράς / σημειώσεις", () => {
  it("περνά στο μήνυμα του χρήστη με οδηγία να μη το αντιγράψει ούτε να το αντικρούσει", () => {
    const { system, user } = buildEpisodePackPrompt({
      idea: "Το Πολυτεχνείο",
      preset: history,
      sceneCount: 9,
      referenceText: "  14-17 Νοεμβρίου 1973, κατάληψη του Πολυτεχνείου.  ",
    });
    expect(user).toContain("Reference notes from the user:\n<<<\n14-17 Νοεμβρίου 1973, κατάληψη του Πολυτεχνείου.\n>>>");
    expect(system).toContain("do not contradict them");
    expect(system).toContain("do not copy long passages");
  });

  it("το Εικαστικό Λεξικό βρίσκει όρους και μέσα στις σημειώσεις", () => {
    const visualDictionary = [{ id: "t1", term: "ντάκος", aliases: [], description: "barley rusk topped with grated tomato" }];
    const request = { idea: "Κρητικό καλοκαίρι", preset: gastronomy, sceneCount: 6, visualDictionary };
    expect(getPromptVisualTerms(request)).toEqual([]);
    expect(getPromptVisualTerms({ ...request, referenceText: "Σερβίρουμε ντάκος με μυζήθρα." })).toHaveLength(1);
    expect(buildMasterPrompt({ ...request, referenceText: "Σερβίρουμε ντάκος." })).toContain("barley rusk");
  });
});

// --- /api/episode/generate με τις νέες ρυθμίσεις

describe("/api/episode/generate: διάρκεια, δομή, σημειώσεις", () => {
  const pack = (count: number) => ({
    title: "Η Χιονάτη και οι επτά νάνοι",
    scenes: Array.from({ length: count }, (_, i) => ({
      title: `Σκηνή ${i + 1}`,
      narrationText: `Μια φορά κι έναν καιρό, σκηνή ${i + 1}.`,
      ttsText: "",
      imagePrompt: "storybook forest",
      motionType: "zoom-in",
      overlayCard: { type: "none", heading: "", subheading: "", items: [] },
    })),
    seo: { youtubeTitles: ["Χιονάτη"], description: "", tags: [], thumbnailPrompt: "", blogArticleMarkdown: "" },
  });
  const post = (json: unknown) =>
    generatePOST(localRequest("/api/episode/generate", { method: "POST", json }));

  it("Full Video: 36 σκηνές, και ο στόχος, η δομή και οι σημειώσεις φτάνουν στο Claude", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    const calls = stubFetch(() => claudeStream(JSON.stringify(pack(36))));
    const response = await post({
      idea: "Η Χιονάτη και οι 7 νάνοι",
      presetId: "kids-16-9",
      sceneCount: 36,
      durationTarget: "full-8m",
      blueprint: "fairytale",
      referenceText: "Η εκδοχή των αδελφών Γκριμ.",
    });
    expect(response.status).toBe(200);
    const result = (await response.json()) as { pack: { scenes: unknown[] } };
    expect(result.pack.scenes).toHaveLength(36);
    const system = JSON.stringify(calls[0].body.system);
    expect(system).toContain("Exactly 36 scenes");
    expect(system).toContain('Target length: \\"Full Video\\"');
    expect(system).toContain("Once upon a time");
    expect(JSON.stringify(calls[0].body.messages)).toContain("αδελφών Γκριμ");
  });

  it.each([
    ["άγνωστη διάρκεια", { durationTarget: "forever" }],
    ["άγνωστη δομή", { blueprint: "sonnet" }],
    ["πολύ μεγάλο κείμενο αναφοράς", { referenceText: "α".repeat(12_001) }],
    ["41 σκηνές", { sceneCount: 41 }],
  ])("απορρίπτει %s με 400", async (_label, extra) => {
    noKeys();
    const response = await post({ idea: "Θέμα επεισοδίου", presetId: "history-16-9", ...extra });
    expect(response.status).toBe(400);
  });
});

// --- Brainstormer

describe("τοπικές προτάσεις (χωρίς API key)", () => {
  it.each([
    ["Παραμύθια για παιδιά", "fairytales"],
    ["Μύθοι & αλήθειες", "myth-busting"],
    ["ΜΥΘΟΣ Ή ΑΛΗΘΕΙΑ", "myth-busting"],
    ["Ελληνική μυθολογία", "mythology"],
    ["Facts τεχνολογίας", "tech"],
    ["Ελληνική ιστορία", "history"],
    ["Παραδοσιακές συνταγές", "gastronomy"],
    ["Γλυκά της γιαγιάς", "gastronomy"],
    ["Ιστορίες για το σπίτι", "history"],
    ["Κάτι εντελώς άλλο", null],
  ])("«%s» → %s", (prompt, category) => {
    expect(detectLocalCategory(prompt)).toBe(category);
  });

  it("6 μοναδικές προτάσεις με τίτλο, hook και δομή της κατηγορίας", () => {
    const suggestions = localSuggestions({ categoryPrompt: "Παραμύθια για παιδιά" });
    expect(suggestions).toHaveLength(BRAINSTORM_COUNT);
    expect(new Set(suggestions.map((item) => titleKey(item.title))).size).toBe(BRAINSTORM_COUNT);
    for (const item of suggestions) {
      expect(item.title.length).toBeGreaterThan(3);
      expect(item.hook).toMatch(/[α-ω]/u);
      expect(item.suggestedBlueprint).toBe("fairytale");
    }
    expect(suggestions[0].title).toBe("Η Χιονάτη και οι επτά νάνοι");
  });

  it("«Άλλες προτάσεις»: καμία από όσες έχουν ήδη προταθεί", () => {
    const first = localSuggestions({ categoryPrompt: "Μύθοι & αλήθειες" });
    const second = localSuggestions({ categoryPrompt: "Μύθοι & αλήθειες", excludeTitles: first.map((item) => item.title) });
    expect(second).toHaveLength(6);
    const seen = new Set(first.map((item) => titleKey(item.title)));
    for (const item of second) expect(seen.has(titleKey(item.title))).toBe(false);
    expect(second.every((item) => item.suggestedBlueprint === "myth-vs-truth")).toBe(true);
  });

  it("όταν τελειώσει η κατηγορία, συνεχίζει με άλλες· και μετά από όλες, ξανά από την αρχή", () => {
    let shown: string[] = [];
    for (let round = 0; round < 20; round++) {
      const batch = localSuggestions({ categoryPrompt: "Facts τεχνολογίας", excludeTitles: shown });
      expect(batch).toHaveLength(6);
      shown = [...shown, ...batch.map((item) => item.title)];
    }
  });

  it("χωρίς σαφή κατηγορία: ακολουθεί το κανάλι, αλλιώς λίγο από όλα", () => {
    expect(localSuggestions({ categoryPrompt: "κάτι ωραίο", preset: gastronomy })[0].suggestedBlueprint).toBe("recipe-steps");
    expect(localSuggestions({ categoryPrompt: "κάτι ωραίο", preset: myths })[0].suggestedBlueprint).toBe("myth-vs-truth");
    const mixed = localSuggestions({ categoryPrompt: "κάτι ωραίο" });
    expect(new Set(mixed.map((item) => item.suggestedBlueprint)).size).toBeGreaterThan(2);
  });

  it("titleKey: χωρίς τόνους, κεφαλαία, άρθρο και στίξη", () => {
    expect(titleKey("«Η Χιονάτη και οι 7 νάνοι!»")).toBe(titleKey("χιονατη και οι 7 ΝΑΝΟΙ"));
  });

  it("normalizeSuggestions: κόβει διπλές, εξαιρεμένες, άγνωστες δομές και κρατά έως 6", () => {
    const result = normalizeSuggestions(
      [
        { title: "Α θέμα", hook: "h", suggestedBlueprint: "fairytale" },
        { title: "α ΘΕΜΑ", hook: "h", suggestedBlueprint: "fairytale" },
        { title: "Παλιό", hook: "h", suggestedBlueprint: "fairytale" },
        { title: "  ", hook: "h", suggestedBlueprint: "fairytale" },
        { title: "Νέο", hook: "h", suggestedBlueprint: "haiku" },
        ...Array.from({ length: 10 }, (_, i) => ({ title: `Ιδέα ${i}`, hook: "h", suggestedBlueprint: "fact-explainer" })),
      ],
      ["παλιό"],
    );
    expect(result).toHaveLength(6);
    expect(result.map((item) => item.title).slice(0, 2)).toEqual(["Α θέμα", "Νέο"]);
    expect(result[1].suggestedBlueprint).toBe("auto");
  });

  it("JSON Schema: strict, με τις 4 δομές", () => {
    const schema = JSON.stringify(getBrainstormJsonSchema());
    expect(schema).not.toContain("$schema");
    expect(schema).toContain('"additionalProperties":false');
    for (const id of CONCRETE_BLUEPRINTS) expect(schema).toContain(id);
  });
});

describe("/api/brainstorm", () => {
  const brainstorm = async (json: unknown) => {
    const response = await brainstormPOST(localRequest("/api/brainstorm", { method: "POST", json }));
    return { status: response.status, body: (await response.json()) as BrainstormResult & { error?: string } };
  };

  it("χωρίς κλειδί: 200 με 6 τοπικές προτάσεις, χωρίς κλήση σε εξωτερικό API", async () => {
    noKeys();
    const calls = stubFetch(() => new Response("no", { status: 500 }));
    const { status, body } = await brainstorm({ categoryPrompt: "Παραμύθια για παιδιά", presetId: "kids-16-9" });
    expect(status).toBe(200);
    expect(body.source).toBe("local");
    expect(body.notice).toBeUndefined();
    expect(body.suggestions).toHaveLength(6);
    expect(calls).toHaveLength(0);
  });

  it("χωρίς κλειδί, «Άλλες προτάσεις»: νέοι τίτλοι", async () => {
    noKeys();
    const first = await brainstorm({ categoryPrompt: "Facts τεχνολογίας" });
    const titles = first.body.suggestions.map((item) => item.title);
    const second = await brainstorm({ categoryPrompt: "Facts τεχνολογίας", excludeTitles: titles });
    expect(second.body.suggestions.some((item) => titles.includes(item.title))).toBe(false);
  });

  it("με Claude: effort low, structured output, κανάλι και εξαιρέσεις στο prompt", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    const llm = {
      suggestions: [
        { title: "Ο Θησέας στην Κρήτη", hook: "Ένα κουβάρι κλωστή άλλαξε τα πάντα.", suggestedBlueprint: "fairytale" },
        { title: "Ο Ίκαρος", hook: "Δεν άκουσε τον πατέρα του.", suggestedBlueprint: "fairytale" },
        { title: "Ο Ίκαρος!", hook: "Διπλός.", suggestedBlueprint: "fairytale" },
        { title: "Η Άλωση της Τροίας", hook: "Ένα ξύλινο άλογο.", suggestedBlueprint: "myth-vs-truth" },
      ],
    };
    const calls = stubFetch(() => claudeStream(JSON.stringify(llm)));
    const { status, body } = await brainstorm({
      categoryPrompt: "Ελληνική μυθολογία",
      presetId: "history-16-9",
      excludeTitles: ["Η Άλωση της Τροίας"],
    });
    expect(status).toBe(200);
    expect(body.source).toBe("llm");
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.suggestions.map((item) => item.title)).toEqual(["Ο Θησέας στην Κρήτη", "Ο Ίκαρος"]);
    expect(calls[0].body).toMatchObject({
      output_config: { effort: "low", format: { type: "json_schema" } },
    });
    expect(JSON.stringify(calls[0].body.system)).toContain(history.name);
    const message = JSON.stringify(calls[0].body.messages);
    expect(message).toContain("Ελληνική μυθολογία");
    expect(message).toContain("Η Άλωση της Τροίας");
  });

  it("με μόνο OpenAI: strict JSON schema episode_ideas", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "sk-openai-test");
    const calls = stubFetch(() =>
      Response.json({
        choices: [
          {
            finish_reason: "stop",
            message: { content: JSON.stringify({ suggestions: [{ title: "Το πρώτο SMS", hook: "1992.", suggestedBlueprint: "fact-explainer" }] }) },
          },
        ],
      }),
    );
    const { body } = await brainstorm({ categoryPrompt: "Facts τεχνολογίας" });
    expect(body.source).toBe("llm");
    expect(calls[0].body).toMatchObject({ response_format: { json_schema: { name: "episode_ideas", strict: true } } });
  });

  it("σφάλμα ή άρνηση του LLM: τοπικές προτάσεις με εξήγηση, όχι σφάλμα", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    stubFetch(() => claudeStream("", "refusal"));
    const { status, body } = await brainstorm({ categoryPrompt: "Μύθοι & αλήθειες" });
    expect(status).toBe(200);
    expect(body.source).toBe("local");
    expect(body.notice).toContain("αρνήθηκε");
    expect(body.suggestions).toHaveLength(6);
  });

  it("το LLM επέστρεψε μόνο ήδη γνωστές ιδέες: τοπικές προτάσεις", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    stubFetch(() => claudeStream(JSON.stringify({ suggestions: [{ title: "Ο Ίκαρος", hook: "x", suggestedBlueprint: "fairytale" }] })));
    const { body } = await brainstorm({ categoryPrompt: "Μυθολογία", excludeTitles: ["Ίκαρος"] });
    expect(body.source).toBe("local");
    expect(body.suggestions).toHaveLength(6);
  });

  it.each([
    ["κενή κατηγορία", { categoryPrompt: " " }],
    ["πολύ μεγάλη κατηγορία", { categoryPrompt: "α".repeat(201) }],
    ["μη έγκυρο preset", { categoryPrompt: "Παραμύθια", presetId: "../x" }],
    ["preset που δεν υπάρχει", { categoryPrompt: "Παραμύθια", presetId: "custom-nothere" }],
    ["εξαιρέσεις που δεν είναι λίστα", { categoryPrompt: "Παραμύθια", excludeTitles: "Χιονάτη" }],
  ])("απορρίπτει %s με 400", async (_label, json) => {
    noKeys();
    expect((await brainstorm(json)).status).toBe(400);
  });

  it.each(foreignRequests("/api/brainstorm", { method: "POST", json: { categoryPrompt: "Παραμύθια" } }))(
    "απορρίπτει αίτημα από %s με 403",
    async (_label, request) => {
      expect((await brainstormPOST(request())).status).toBe(403);
    },
  );
});
