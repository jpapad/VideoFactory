import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { UserFacingError } from "../http";
import type { JsonRequest } from "./types";

export const CLAUDE_MODEL = "claude-opus-5-5";

/** Για λάθη που ο χρήστης μπορεί να διορθώσει, ένα μήνυμα που λέει τι να κάνει. */
export function describeClaudeError(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) {
    return "Το Claude απέρριψε το ANTHROPIC_API_KEY. Έλεγξε το κλειδί στο .env.local.";
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return "Το ANTHROPIC_API_KEY δεν έχει πρόσβαση σε αυτό το μοντέλο.";
  }
  if (error instanceof Anthropic.RateLimitError) {
    return "Το Claude έφτασε το όριο κλήσεων. Δοκίμασε ξανά σε λίγο.";
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return "Δεν υπήρξε σύνδεση με το Claude.";
  }
  if (error instanceof Anthropic.APIError) {
    return `Το Claude απάντησε με σφάλμα ${error.status ?? ""}: ${error.message}`;
  }
  if (error instanceof UserFacingError) return error.message;
  return `Σφάλμα στην κλήση του Claude: ${error instanceof Error ? error.message : String(error)}`;
}

/**
 * Ένα αίτημα με structured JSON output. Ο έλεγχος του stop_reason γίνεται πριν το parse: αν
 * το SDK έκανε μόνο του parse, μια άρνηση (κενό κείμενο) θα έσκαγε ως «Failed to parse».
 */
export async function requestClaudeJson<T>(
  apiKey: string,
  {
    system,
    user,
    schema,
    task,
    effort,
    maxTokens,
    timeoutMs,
    signal,
  }: JsonRequest<T>,
): Promise<T> {
  const { type, schema: jsonSchema } = betaZodOutputFormat(schema);
  // Μόνο το κλειδί του .env.local· το SDK δεν ψάχνει τότε για άλλα credentials.
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: timeoutMs });
  const stream = client.beta.messages.stream(
    {
      model: CLAUDE_MODEL,
      max_tokens: maxTokens,
      // Αν το μοντέλο αρνηθεί για λόγους πολιτικής, ο server ξανατρέχει το αίτημα σε άλλο μοντέλο.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort, format: { type, schema: jsonSchema } },
      system,
      messages: [{ role: "user", content: user }],
    },
    { signal },
  );
  const message = await stream.finalMessage();

  if (message.stop_reason === "refusal") {
    throw new UserFacingError(
      `Το Claude αρνήθηκε να επεξεργαστεί ${task}.`,
      502,
    );
  }
  if (message.stop_reason === "max_tokens") {
    throw new UserFacingError(
      `Η απάντηση του Claude για ${task} κόπηκε πριν ολοκληρωθεί.`,
      502,
    );
  }

  const text = message.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new UserFacingError(
      `Το Claude δεν επέστρεψε έγκυρο JSON για ${task}.`,
      502,
    );
  }
  return result.data;
}
