import { z } from "zod";

/** Σφάλμα με μήνυμα που μπορεί να εμφανιστεί αυτούσιο στον χρήστη. */
export class UserFacingError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "UserFacingError";
  }
}

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Η εφαρμογή ξοδεύει ElevenLabs credits και γράφει στον δίσκο. Δεχόμαστε μόνο κλήσεις
 * από την ίδια τη σελίδα, όχι από άλλο site που είναι ανοιχτό στον browser.
 */
export function assertLocalRequest(request: Request): void {
  const host = request.headers.get("host") ?? "";
  const hostname = host.replace(/:\d+$/, "");
  const origin = request.headers.get("origin");
  const isCrossOrigin = origin !== null && origin !== `http://${host}`;
  if (!LOCAL_HOSTNAMES.has(hostname) || isCrossOrigin) {
    throw new UserFacingError("Επιτρέπονται μόνο τοπικές κλήσεις.", 403);
  }
}

export async function parseJsonBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<T> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new UserFacingError("Το αίτημα δεν περιέχει έγκυρο JSON.");
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new UserFacingError(
      `Μη έγκυρα δεδομένα (${issue.path.join(".") || "body"}): ${issue.message}`,
    );
  }
  return result.data;
}

export function toUserMessage(error: unknown): string {
  if (error instanceof UserFacingError) return error.message;
  console.error(error);
  const detail = error instanceof Error ? error.message : String(error);
  return `Απρόσμενο σφάλμα: ${detail}`;
}

export function errorResponse(error: unknown): Response {
  const status = error instanceof UserFacingError ? error.status : 500;
  return Response.json({ error: toUserMessage(error) }, { status });
}
