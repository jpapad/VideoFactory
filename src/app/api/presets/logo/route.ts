import {
  assertLocalRequest,
  errorResponse,
  UserFacingError,
} from "@/server/http";
import { saveLogo } from "@/server/logo";

/**
 * POST multipart { file } -> 201 { logoUrl }
 * Λογότυπο καναλιού: PNG, WebP ή SVG (χωρίς scripts και εξωτερικές αναφορές), έως 2 MB.
 * Το logoUrl αποθηκεύεται στο preset με το PUT /api/presets.
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new UserFacingError("Το αίτημα πρέπει να είναι multipart/form-data.");
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      throw new UserFacingError("Λείπει το αρχείο του λογοτύπου.");
    }
    const logoUrl = await saveLogo(file);
    return Response.json({ logoUrl }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
