import {
  brainstormLlmSchema,
  buildBrainstormPrompt,
  getBrainstormJsonSchema,
  localSuggestions,
  normalizeSuggestions,
  type BrainstormResult,
} from "../lib/brainstorm";
import type { ChannelPreset, Series } from "../types/episode";
import { getLlmProvider } from "./llm";

/**
 * 6 προτάσεις επεισοδίων. Με LLM, πρωτότυπες· χωρίς κλειδί, ή αν το LLM αποτύχει, οι τοπικές
 * προτάσεις, ώστε το «Πρότεινέ μου ιδέες» να δίνει πάντα αποτέλεσμα.
 */
export async function brainstormIdeas({
  categoryPrompt,
  preset,
  excludeTitles,
  series = null,
  signal,
}: {
  categoryPrompt: string;
  preset: ChannelPreset | null;
  excludeTitles: readonly string[];
  /** Η επιλεγμένη σειρά του καναλιού, για ιδέες που ταιριάζουν σε αυτήν. */
  series?: Series | null;
  signal: AbortSignal;
}): Promise<BrainstormResult> {
  const local = (notice?: string): BrainstormResult => ({
    suggestions: localSuggestions({ categoryPrompt, preset, excludeTitles }),
    source: "local",
    ...(notice ? { notice } : {}),
  });

  const llm = getLlmProvider();
  if (!llm) return local();

  try {
    const raw = await llm.requestJson({
      ...buildBrainstormPrompt({ categoryPrompt, preset, excludeTitles, series }),
      schema: brainstormLlmSchema,
      jsonSchema: getBrainstormJsonSchema(),
      schemaName: "episode_ideas",
      task: "τις προτάσεις θεμάτων",
      effort: "low",
      maxTokens: 4_000,
      timeoutMs: 90_000,
      signal,
    });
    const suggestions = normalizeSuggestions(raw.suggestions, excludeTitles);
    if (suggestions.length === 0) {
      return local(`Το ${llm.label} δεν έδωσε νέες προτάσεις· δες μερικές έτοιμες ιδέες.`);
    }
    return { suggestions, source: "llm", model: llm.model };
  } catch (error) {
    if (signal.aborted) throw error;
    console.error(error);
    return local(`${llm.describeError(error)} Εμφανίζονται έτοιμες προτάσεις.`);
  }
}
