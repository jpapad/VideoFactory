import {
  buildSceneDrafts,
  getWordTargets,
  groupUnitsLocally,
  normalizeScenePlan,
  splitScriptIntoUnits,
  type ScriptSplitResult,
} from "../../lib/script-split";
import type { ChannelPreset } from "../../types/episode";
import { UserFacingError } from "../http";
import { getLlmProvider } from "../llm";
import { readPronunciationRules } from "../pronunciation-store";
import {
  buildScenePlanRequest,
  SCENE_PLAN_JSON_SCHEMA,
  scenePlanSchema,
} from "./plan";

const MAX_UNITS = 2000;

export async function splitScript({
  rawScript,
  preset,
  targetSceneSeconds,
  signal,
}: {
  rawScript: string;
  preset: ChannelPreset;
  targetSceneSeconds: number;
  signal: AbortSignal;
}): Promise<ScriptSplitResult> {
  const targets = getWordTargets(targetSceneSeconds);
  const units = splitScriptIntoUnits(rawScript, targets.max);
  if (units.length === 0) {
    throw new UserFacingError("Το σενάριο δεν περιέχει κείμενο.");
  }
  if (units.length > MAX_UNITS) {
    throw new UserFacingError(
      `Το σενάριο βγάζει πάνω από ${MAX_UNITS} προτάσεις. Χώρισέ το σε μικρότερα επεισόδια.`,
      413,
    );
  }
  const rules = await readPronunciationRules();
  const local = () =>
    buildSceneDrafts(
      units,
      groupUnitsLocally(units, targets).map((index) => ({ index, title: "" })),
      rules,
    );

  const llm = getLlmProvider();
  if (!llm) return { scenes: local(), provider: "local" };

  try {
    const plan = await llm.requestJson({
      ...buildScenePlanRequest(units, targets, targetSceneSeconds, preset),
      schema: scenePlanSchema,
      jsonSchema: SCENE_PLAN_JSON_SCHEMA,
      schemaName: "scene_plan",
      task: "το σενάριο",
      // Ομαδοποίηση και τίτλοι είναι απλή δουλειά· το low κρατά τη χρονοκαθυστέρηση μικρή.
      effort: "low",
      maxTokens: 32_000,
      timeoutMs: 120_000,
      signal,
    });
    const starts = normalizeScenePlan(units, plan.scenes, targets);
    return {
      scenes: buildSceneDrafts(units, starts, rules),
      provider: llm.provider,
      model: llm.model,
    };
  } catch (error) {
    if (signal.aborted) throw error;
    // Το εργαλείο πρέπει να δουλεύει πάντα: αν το LLM αποτύχει, πέφτουμε στον τοπικό διαχωρισμό.
    console.error(error);
    return {
      scenes: local(),
      provider: "local",
      warning: `${llm.describeError(error)} Χρησιμοποιήθηκε ο τοπικός διαχωρισμός.`,
    };
  }
}
