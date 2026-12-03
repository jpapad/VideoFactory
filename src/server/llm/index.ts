import { CLAUDE_MODEL, describeClaudeError, requestClaudeJson } from "./claude";
import {
  DEFAULT_OPENAI_MODEL,
  describeOpenAIError,
  requestOpenAIJson,
} from "./openai";
import type { LlmProvider } from "./types";

export type { JsonRequest, LlmProvider, LlmProviderId } from "./types";

/** Το Claude έχει προτεραιότητα· το OpenAI χρησιμοποιείται μόνο αν δεν υπάρχει ANTHROPIC_API_KEY. */
export function getLlmProvider(): LlmProvider | null {
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (anthropicKey) {
    return {
      provider: "anthropic",
      model: CLAUDE_MODEL,
      label: "Claude",
      requestJson: (request) => requestClaudeJson(anthropicKey, request),
      describeError: describeClaudeError,
    };
  }
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    const model = process.env.OPENAI_MODEL?.trim() || DEFAULT_OPENAI_MODEL;
    return {
      provider: "openai",
      model,
      label: "OpenAI",
      requestJson: (request) => requestOpenAIJson(openaiKey, model, request),
      describeError: describeOpenAIError,
    };
  }
  return null;
}
