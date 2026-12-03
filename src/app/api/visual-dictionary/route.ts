import { idSchema } from "@/lib/episode-schema";
import {
  findDuplicateVisualTerm,
  MAX_VISUAL_TERMS,
  visualTermInputSchema,
} from "@/lib/visual-dictionary";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
  UserFacingError,
} from "@/server/http";
import {
  readVisualDictionary,
  updateVisualDictionary,
} from "@/server/visual-dictionary-store";
import type { VisualTerm } from "@/types/visual-dictionary";

/** GET -> { terms } */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    return Response.json({ terms: await readVisualDictionary() });
  } catch (error) {
    return errorResponse(error);
  }
}

/** POST { term, aliases?, description } -> 201 { term } */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const input = await parseJsonBody(request, visualTermInputSchema);
    const created = await updateVisualDictionary((terms) => {
      const duplicate = findDuplicateVisualTerm(terms, input);
      if (duplicate) {
        throw new UserFacingError(
          `Ο όρος «${duplicate.name}» υπάρχει ήδη στο λεξικό (στο «${duplicate.existing.term}»).`,
          409,
        );
      }
      if (terms.length >= MAX_VISUAL_TERMS) {
        throw new UserFacingError(
          `Το λεξικό έχει ήδη ${MAX_VISUAL_TERMS} όρους, που είναι το όριο.`,
          422,
        );
      }
      const term: VisualTerm = { id: crypto.randomUUID(), ...input };
      return { terms: [...terms, term], result: term };
    });
    return Response.json({ term: created }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

/** DELETE /api/visual-dictionary?id=... */
export async function DELETE(request: Request) {
  try {
    assertLocalRequest(request);
    const id = idSchema.safeParse(new URL(request.url).searchParams.get("id"));
    if (!id.success) {
      throw new UserFacingError("Λείπει ή δεν είναι έγκυρο το id του όρου.");
    }
    await updateVisualDictionary((terms) => {
      if (!terms.some((term) => term.id === id.data)) {
        throw new UserFacingError("Ο όρος δεν βρέθηκε. Ίσως διαγράφηκε ήδη.", 404);
      }
      return { terms: terms.filter((term) => term.id !== id.data), result: null };
    });
    return Response.json({ deleted: id.data });
  } catch (error) {
    return errorResponse(error);
  }
}
