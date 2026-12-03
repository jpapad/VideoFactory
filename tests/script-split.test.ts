import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/script/split/route";
import {
  autoTitle,
  getWordTargets,
  groupUnitsLocally,
  MOTION_CYCLE,
  normalizeScenePlan,
  splitScriptIntoUnits,
  type ScriptSplitResult,
} from "@/lib/script-split";
import {
  claudeStream,
  foreignRequests,
  localRequest,
  setupTempProject,
  stubFetch,
} from "./helpers";

setupTempProject();

const SCRIPT = `Το 490 π.Χ. οι Πέρσες αποβιβάστηκαν στον Μαραθώνα με έναν τεράστιο στρατό. Οι Αθηναίοι ήταν πολύ λιγότεροι, αλλά είχαν έναν τολμηρό στρατηγό, τον Μιλτιάδη.

Ο Μιλτιάδης άπλωσε τη φάλαγγα όσο πιο πλατιά μπορούσε. Αδυνάτισε το κέντρο και δυνάμωσε τα δύο άκρα, και όταν οι Πέρσες προχώρησαν στο κέντρο, τα άκρα έκλεισαν γύρω τους σαν τανάλια.

Ποιος έτρεξε να φέρει το μήνυμα στην Αθήνα; Ο Φειδιππίδης, λέει ο θρύλος, έτρεξε σαράντα χιλιόμετρα, φώναξε «Νενικήκαμεν!» και ξεψύχησε. Από εκεί πήρε το όνομά του ο μαραθώνιος. Το ChatGPT δεν υπήρχε τότε.`;

const words = (text: string) => text.split(/\s+/).filter(Boolean);
const targets = getWordTargets(6);

describe("τοπικός διαχωρισμός", () => {
  const units = splitScriptIntoUnits(SCRIPT, targets.max);
  const starts = groupUnitsLocally(units, targets);

  it("6 δευτερόλεπτα αντιστοιχούν σε σκηνές 12-18 λέξεων", () => {
    expect(targets).toEqual({ min: 12, max: 18 });
  });

  it("καμία ενότητα δεν ξεπερνά το όριο λέξεων", () => {
    expect(Math.max(...units.map((u) => u.words))).toBeLessThanOrEqual(
      targets.max,
    );
  });

  it("δεν σπάει πρόταση στο «π.Χ.» ούτε χάνει λέξη", () => {
    expect(units[0].text.startsWith("Το 490 π.Χ. οι Πέρσες")).toBe(true);
    expect(units.flatMap((u) => words(u.text))).toEqual(words(SCRIPT));
  });

  it("οι σκηνές σέβονται τις παραγράφους και μένουν κοντά στο εύρος", () => {
    const paragraphStarts = units.flatMap((u, i) =>
      u.paragraphStart ? [i] : [],
    );
    for (const start of paragraphStarts) expect(starts).toContain(start);
    const sizes = starts.map((start, i) =>
      units
        .slice(start, starts[i + 1] ?? units.length)
        .reduce((n, u) => n + u.words, 0),
    );
    for (const size of sizes)
      expect(size).toBeLessThanOrEqual(Math.round(targets.max * 1.3));
  });

  it("αυτόματος τίτλος από τις πρώτες λέξεις, χωρίς στίξη στο τέλος", () => {
    expect(autoTitle("Ποιος έτρεξε να φέρει το μήνυμα στην Αθήνα;")).toBe(
      "Ποιος έτρεξε να φέρει το μήνυμα…",
    );
    expect(autoTitle("«Νενικήκαμεν!»")).toBe("Νενικήκαμεν");
  });
});

describe("normalizeScenePlan (απαντήσεις LLM)", () => {
  const units = splitScriptIntoUnits(SCRIPT, targets.max);

  it("αγνοεί δείκτες εκτός ορίων και διπλούς, και ξεκινά πάντα από την πρώτη ενότητα", () => {
    const plan = normalizeScenePlan(
      units,
      [
        { startUnit: 3, title: "Η φάλαγγα" },
        { startUnit: 3, title: "διπλό" },
        { startUnit: 0, title: "εκτός" },
        { startUnit: 999, title: "εκτός" },
      ],
      targets,
    );
    expect(plan[0]).toEqual({ index: 0, title: "" });
    expect(plan.filter((s) => s.index === 2)).toEqual([
      { index: 2, title: "Η φάλαγγα" },
    ]);
    expect(plan.every((s) => s.index >= 0 && s.index < units.length)).toBe(
      true,
    );
  });

  it("σπάει σκηνή που βγήκε πολύ μεγάλη", () => {
    const plan = normalizeScenePlan(
      units,
      [{ startUnit: 1, title: "Όλα" }],
      targets,
    );
    expect(plan.length).toBeGreaterThan(1);
    expect(plan[0].title).toBe("Όλα");
  });
});

// --- API

const split = async (json: unknown) => {
  const response = await POST(
    localRequest("/api/script/split", { method: "POST", json }),
  );
  return {
    status: response.status,
    body: (await response.json()) as ScriptSplitResult & { error?: string },
  };
};

const joined = (result: ScriptSplitResult) =>
  words(result.scenes.map((s) => s.narrationText).join(" "));

describe("POST /api/script/split", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const noKeys = () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
  };

  it("χωρίς κλειδιά: τοπικός διαχωρισμός, κείμενο αυτούσιο, λεξικό μόνο στο ttsText", async () => {
    noKeys();
    const calls = stubFetch(
      () => new Response("δεν έπρεπε να κληθεί", { status: 500 }),
    );
    const { status, body } = await split({
      rawScript: SCRIPT,
      presetId: "history-16-9",
    });
    expect(status).toBe(200);
    expect(body.provider).toBe("local");
    expect(calls).toHaveLength(0);
    expect(joined(body)).toEqual(words(SCRIPT));

    const last = body.scenes.at(-1)!;
    expect(last.narrationText).toContain("ChatGPT");
    expect(last.ttsText).toContain("Τσατ Τζι Πι Τι");
    expect(body.scenes[0].ttsText).toContain("προ Χριστού");
    body.scenes.forEach((scene, i) => {
      expect(scene.motionType).toBe(MOTION_CYCLE[i % MOTION_CYCLE.length]);
      expect(scene.title.length).toBeGreaterThan(0);
      expect(scene.durationInSeconds).toBeGreaterThanOrEqual(2);
    });
  });

  it("με ANTHROPIC_API_KEY: καλεί το Claude με structured output και κρατά το κείμενο αυτούσιο", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    vi.stubEnv("OPENAI_API_KEY", "sk-openai-test");
    const plan = {
      scenes: [
        { startUnit: 1, title: "Περσικά πλοία στον Μαραθώνα" },
        { startUnit: 3, title: "Ο Μιλτιάδης σχεδιάζει τη μάχη" },
        { startUnit: 5, title: "Ο Φειδιππίδης τρέχει προς την Αθήνα" },
      ],
    };
    const calls = stubFetch(() => claudeStream(JSON.stringify(plan)));
    const { status, body } = await split({
      rawScript: SCRIPT,
      presetId: "history-16-9",
      targetSceneSeconds: 8,
    });

    expect(status).toBe(200);
    expect(body.provider).toBe("anthropic");
    expect(body.model).toBe("claude-opus-5-5");
    expect(body.scenes.map((s) => s.title)).toEqual(
      plan.scenes.map((s) => s.title),
    );
    expect(joined(body)).toEqual(words(SCRIPT));

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call.url).toContain("https://api.anthropic.com/v1/messages");
    // Το SDK στέλνει το API key ως Bearer token.
    expect(call.headers.get("authorization")).toBe("Bearer sk-ant-test");
    expect(call.headers.get("anthropic-beta")).toContain(
      "server-side-fallback-2026-07-01",
    );
    expect(call.body).toMatchObject({
      model: "claude-opus-5-5",
      stream: true,
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema" } },
    });
    // Το σενάριο φτάνει αριθμημένο στο μοντέλο.
    const prompt = JSON.stringify(call.body.messages);
    expect(prompt).toContain("[1] Το 490 π.Χ.");
  });

  it.each([
    [
      "401",
      () =>
        new Response(
          JSON.stringify({
            type: "error",
            error: {
              type: "authentication_error",
              message: "invalid x-api-key",
            },
          }),
          { status: 401, headers: { "content-type": "application/json" } },
        ),
      "ANTHROPIC_API_KEY",
    ],
    ["refusal", () => claudeStream("", "refusal"), "αρνήθηκε"],
    ["μη έγκυρο JSON", () => claudeStream("δεν είναι json"), "Claude"],
  ])(
    "αν το Claude αποτύχει (%s), πέφτει στον τοπικό διαχωρισμό με προειδοποίηση",
    async (_label, respond, warning) => {
      vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
      stubFetch(respond);
      const { status, body } = await split({
        rawScript: SCRIPT,
        presetId: "kids-16-9",
      });
      expect(status).toBe(200);
      expect(body.provider).toBe("local");
      expect(body.warning).toContain(warning);
      expect(body.warning).toContain("τοπικός διαχωρισμός");
      expect(joined(body)).toEqual(words(SCRIPT));
    },
  );

  it("με μόνο OPENAI_API_KEY: καλεί το OpenAI με strict JSON schema", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "sk-openai-test");
    vi.stubEnv("OPENAI_MODEL", "test-model");
    const calls = stubFetch(() =>
      Response.json({
        choices: [
          {
            finish_reason: "stop",
            message: {
              content: JSON.stringify({
                scenes: [
                  { startUnit: 1, title: "Οι Πέρσες" },
                  { startUnit: 4, title: "Η τανάλια" },
                ],
              }),
            },
          },
        ],
      }),
    );
    const { body } = await split({
      rawScript: SCRIPT,
      presetId: "explainer-shorts-9-16",
    });
    expect(body.provider).toBe("openai");
    expect(body.model).toBe("test-model");
    expect(body.scenes[0].title).toBe("Οι Πέρσες");
    expect(joined(body)).toEqual(words(SCRIPT));
    expect(calls[0].url).toBe("https://api.openai.com/v1/chat/completions");
    expect(calls[0].headers.get("authorization")).toBe("Bearer sk-openai-test");
    expect(calls[0].body).toMatchObject({
      model: "test-model",
      response_format: { type: "json_schema", json_schema: { strict: true } },
    });
  });

  it.each([
    ["κενό σενάριο", { rawScript: "   ", presetId: "history-16-9" }],
    ["άγνωστο preset", { rawScript: "Κείμενο.", presetId: "nope" }],
    [
      "πολύ μεγάλο σενάριο",
      { rawScript: "λέξη ".repeat(12_000), presetId: "history-16-9" },
    ],
    [
      "διάρκεια εκτός ορίων",
      {
        rawScript: "Κείμενο.",
        presetId: "history-16-9",
        targetSceneSeconds: 999,
      },
    ],
  ])("απορρίπτει %s με 400", async (_label, json) => {
    noKeys();
    const { status, body } = await split(json);
    expect(status).toBe(400);
    expect(body.error).toBeTruthy();
  });

  it.each(
    foreignRequests("/api/script/split", {
      method: "POST",
      json: { rawScript: "Α.", presetId: "history-16-9" },
    }),
  )("απορρίπτει αίτημα από %s με 403", async (_label, request) => {
    expect((await POST(request())).status).toBe(403);
  });
});
