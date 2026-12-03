import { UserFacingError } from "../http";
import type { JsonRequest } from "./types";

const CHAT_COMPLETIONS_URL = "https://api.openai.com/v1/chat/completions";
/** Αλλάζει με OPENAI_MODEL στο .env.local. */
export const DEFAULT_OPENAI_MODEL = "gpt-5-mini";

interface ChatCompletion {
  choices?: {
    finish_reason?: string;
    message?: { content?: string | null; refusal?: string | null };
  }[];
  error?: { message?: string };
}

function describeStatus(status: number, detail: string): string {
  if (status === 401) {
    return "Το OpenAI απέρριψε το OPENAI_API_KEY. Έλεγξε το κλειδί στο .env.local.";
  }
  if (status === 404) {
    return `Το OpenAI δεν βρήκε το μοντέλο. Έλεγξε το OPENAI_MODEL (${detail}).`;
  }
  if (status === 429) {
    return "Το OpenAI έφτασε το όριο κλήσεων ή τελείωσαν τα credits. Δοκίμασε ξανά αργότερα.";
  }
  return `Το OpenAI απάντησε με σφάλμα ${status}: ${detail}`;
}

export function describeOpenAIError(error: unknown): string {
  if (error instanceof UserFacingError) return error.message;
  return `Σφάλμα στην κλήση του OpenAI: ${error instanceof Error ? error.message : String(error)}`;
}

export async function requestOpenAIJson<T>(
  apiKey: string,
  model: string,
  {
    system,
    user,
    schema,
    jsonSchema,
    schemaName,
    task,
    timeoutMs,
    signal,
  }: JsonRequest<T>,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: schemaName, strict: true, schema: jsonSchema },
        },
      }),
      cache: "no-store",
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new UserFacingError("Δεν υπήρξε σύνδεση με το OpenAI.", 502, {
      cause: error,
    });
  }

  const body = (await response
    .json()
    .catch(() => null)) as ChatCompletion | null;
  if (!response.ok) {
    throw new UserFacingError(
      describeStatus(
        response.status,
        body?.error?.message?.slice(0, 300) ?? model,
      ),
      502,
    );
  }
  const choice = body?.choices?.[0];
  if (choice?.message?.refusal) {
    throw new UserFacingError(
      `Το OpenAI αρνήθηκε να επεξεργαστεί ${task}.`,
      502,
    );
  }
  if (choice?.finish_reason === "length") {
    throw new UserFacingError(
      `Η απάντηση του OpenAI για ${task} κόπηκε πριν ολοκληρωθεί.`,
      502,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(choice?.message?.content ?? "");
  } catch {
    throw new UserFacingError(
      `Το OpenAI δεν επέστρεψε έγκυρο JSON για ${task}.`,
      502,
    );
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new UserFacingError(
      `Το OpenAI επέστρεψε JSON σε λάθος μορφή για ${task}.`,
      502,
    );
  }
  return result.data;
}
