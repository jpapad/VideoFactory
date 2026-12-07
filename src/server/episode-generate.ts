import {
  buildEpisodePackPrompt,
  episodePackLlmSchema,
  getEpisodePackJsonSchema,
  normalizeEpisodePack,
  type EpisodePack,
  type EpisodePackRequest,
} from "../lib/episode-pack";
import type { RecipeData } from "../lib/recipe";
import type { ChannelPreset } from "../types/episode";
import { UserFacingError } from "./http";
import { getLlmProvider, type LlmProviderId } from "./llm";
import { readPronunciationRules } from "./pronunciation-store";
import { readVisualDictionary } from "./visual-dictionary-store";

export interface GeneratedEpisode {
  pack: EpisodePack;
  provider: LlmProviderId;
  model: string;
}

export const NO_LLM_MESSAGE =
  "Για αυτόματη δημιουργία χρειάζεται ANTHROPIC_API_KEY ή OPENAI_API_KEY στο .env.local. Χωρίς κλειδί, χρησιμοποίησε την «Αντιγραφή Master Prompt» στο Claude και επικόλλησε εδώ το JSON.";

export async function generateEpisodePack({
  idea,
  preset,
  sceneCount,
  recipe,
  durationTarget,
  blueprint,
  referenceText,
  signal,
}: {
  idea: string;
  preset: ChannelPreset;
  sceneCount: number;
  recipe?: RecipeData;
  durationTarget?: EpisodePackRequest["durationTarget"];
  blueprint?: EpisodePackRequest["blueprint"];
  referenceText?: string;
  signal: AbortSignal;
}): Promise<GeneratedEpisode> {
  const llm = getLlmProvider();
  if (!llm) throw new UserFacingError(NO_LLM_MESSAGE, 400);
  const [rules, visualDictionary] = await Promise.all([
    readPronunciationRules(),
    readVisualDictionary(),
  ]);

  let raw: unknown;
  try {
    raw = await llm.requestJson({
      ...buildEpisodePackPrompt({
        idea,
        preset,
        sceneCount,
        recipe,
        visualDictionary,
        durationTarget,
        blueprint,
        referenceText,
      }),
      schema: episodePackLlmSchema,
      jsonSchema: getEpisodePackJsonSchema(),
      schemaName: "episode_pack",
      task: "την ιδέα του επεισοδίου",
      // Γράφει ολόκληρο σενάριο, SEO και άρθρο: εδώ η ποιότητα μετρά περισσότερο από την ταχύτητα.
      effort: "medium",
      maxTokens: 64_000,
      // Ένα Mini-Doc ή Full Video (18–36 σκηνές) γράφεται αισθητά πιο αργά.
      timeoutMs: sceneCount > 20 ? 600_000 : 300_000,
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    console.error(error);
    throw new UserFacingError(
      `${llm.describeError(error)} Δοκίμασε ξανά ή χρησιμοποίησε το Master Prompt.`,
      502,
    );
  }

  try {
    return {
      pack: normalizeEpisodePack(raw, preset, rules),
      provider: llm.provider,
      model: llm.model,
    };
  } catch (error) {
    throw new UserFacingError(
      `Το ${llm.label} επέστρεψε επεισόδιο που δεν μπορεί να χρησιμοποιηθεί: ${error instanceof Error ? error.message : String(error)}`,
      502,
    );
  }
}
