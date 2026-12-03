import type { z } from "zod";

export type LlmProviderId = "anthropic" | "openai";

/** Ένα αίτημα που επιστρέφει JSON με συγκεκριμένο σχήμα, ίδιο για Claude και OpenAI. */
export interface JsonRequest<T> {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  /** Το ίδιο σχήμα σε JSON Schema, για το strict mode του OpenAI. */
  jsonSchema: Record<string, unknown>;
  schemaName: string;
  /** Τι επεξεργάζεται, για τα μηνύματα σφάλματος: «το σενάριο», «την ιδέα». */
  task: string;
  effort: "low" | "medium" | "high";
  maxTokens: number;
  timeoutMs: number;
  signal: AbortSignal;
}

export interface LlmProvider {
  provider: LlmProviderId;
  model: string;
  label: string;
  requestJson: <T>(request: JsonRequest<T>) => Promise<T>;
  describeError: (error: unknown) => string;
}
