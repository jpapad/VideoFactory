import { idSchema } from "@/lib/episode-schema";
import { findDuplicateRule } from "@/lib/pronunciation";
import {
  MAX_PRONUNCIATION_RULES,
  pronunciationInputSchema,
  pronunciationRuleSchema,
} from "@/lib/pronunciation-schema";
import type {
  PronunciationRule,
  PronunciationRuleInput,
} from "@/types/pronunciation";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
  UserFacingError,
} from "@/server/http";
import {
  readPronunciationRules,
  updatePronunciationRules,
} from "@/server/pronunciation-store";

function assertUnique(
  rules: PronunciationRule[],
  candidate: PronunciationRuleInput,
  ignoreId?: string,
): void {
  const duplicate = findDuplicateRule(rules, candidate, ignoreId);
  if (duplicate) {
    throw new UserFacingError(
      `Υπάρχει ήδη κανόνας για τον όρο «${duplicate.term}».`,
      409,
    );
  }
}

function notFound(): never {
  throw new UserFacingError("Ο κανόνας δεν βρέθηκε. Ίσως διαγράφηκε ήδη.", 404);
}

export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    return Response.json({ rules: await readPronunciationRules() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const input = await parseJsonBody(request, pronunciationInputSchema);
    const rule = await updatePronunciationRules((rules) => {
      assertUnique(rules, input);
      if (rules.length >= MAX_PRONUNCIATION_RULES) {
        throw new UserFacingError(
          `Το λεξικό έχει ήδη ${MAX_PRONUNCIATION_RULES} κανόνες, που είναι το όριο.`,
          422,
        );
      }
      const created: PronunciationRule = { id: crypto.randomUUID(), ...input };
      return { rules: [...rules, created], result: created };
    });
    return Response.json({ rule }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    assertLocalRequest(request);
    const input = await parseJsonBody(request, pronunciationRuleSchema);
    const rule = await updatePronunciationRules((rules) => {
      const index = rules.findIndex((r) => r.id === input.id);
      if (index < 0) notFound();
      assertUnique(rules, input, input.id);
      return { rules: rules.with(index, input), result: input };
    });
    return Response.json({ rule });
  } catch (error) {
    return errorResponse(error);
  }
}

/** DELETE /api/pronunciations?id=... */
export async function DELETE(request: Request) {
  try {
    assertLocalRequest(request);
    const id = idSchema.safeParse(new URL(request.url).searchParams.get("id"));
    if (!id.success) {
      throw new UserFacingError("Λείπει ή δεν είναι έγκυρο το id του κανόνα.");
    }
    await updatePronunciationRules((rules) => {
      if (!rules.some((r) => r.id === id.data)) notFound();
      return { rules: rules.filter((r) => r.id !== id.data), result: null };
    });
    return Response.json({ deleted: id.data });
  } catch (error) {
    return errorResponse(error);
  }
}
