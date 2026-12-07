import { assertLocalRequest, errorResponse, UserFacingError } from "@/server/http";
import { importProjectPackage } from "@/server/project-package";
import { readZip } from "@/server/zip";

/**
 * POST multipart -> 201 { episode, notes }: Άνοιγμα Φακέλου Έργου ως νέο επεισόδιο.
 * - Ένας φάκελος: πεδία file (τα αρχεία) και path (η σχετική διαδρομή του καθενός, με τη σειρά).
 * - Ή ένα .zip στο πεδίο file.
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const form = await request.formData().catch(() => null);
    const uploads = (form?.getAll("file") ?? []).filter(
      (value): value is File => value instanceof File,
    );
    if (uploads.length === 0) {
      throw new UserFacingError(
        "Διάλεξε τον φάκελο του έργου (ή το .zip του) για εισαγωγή.",
      );
    }
    const paths = (form?.getAll("path") ?? []).map(String);
    const files = new Map<string, Uint8Array>();
    if (uploads.length === 1 && /\.zip$/i.test(uploads[0].name)) {
      for (const [name, data] of readZip(new Uint8Array(await uploads[0].arrayBuffer()))) {
        files.set(name, data);
      }
    } else {
      for (const [index, file] of uploads.entries()) {
        files.set(paths[index] || file.name, new Uint8Array(await file.arrayBuffer()));
      }
    }
    return Response.json(await importProjectPackage(files), { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
