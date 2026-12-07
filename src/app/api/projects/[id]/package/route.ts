import { episodeFilePath } from "@/server/episodes-store";
import { assertLocalRequest, errorResponse } from "@/server/http";
import { buildProjectZip, writeProjectFolder } from "@/server/project-package";

type Context = RouteContext<"/api/projects/[id]/package">;

async function idFrom({ params }: Context): Promise<string> {
  const { id } = await params;
  // Ελέγχει το id πριν γίνει όνομα αρχείου (400 για «..», κενά, slashes κ.λπ.).
  episodeFilePath(id);
  return id;
}

/**
 * GET -> Ο Φάκελος Έργου ως .zip (project.json, assets/, exports/), για λήψη από τον browser.
 * Δεν αλλάζει τίποτα στο επεισόδιο.
 */
export async function GET(request: Request, context: Context) {
  try {
    assertLocalRequest(request);
    const { fileName, data } = await buildProjectZip(await idFrom(context));
    const ascii = fileName.replace(/[^A-Za-z0-9._-]/g, "_");
    return new Response(data as Uint8Array<ArrayBuffer>, {
      headers: {
        "content-type": "application/zip",
        "content-length": String(data.length),
        "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/** POST -> { folderName, folder, fileCount, bytes, missing }: ο φάκελος γράφεται στο project-folders/. */
export async function POST(request: Request, context: Context) {
  try {
    assertLocalRequest(request);
    return Response.json(await writeProjectFolder(await idFrom(context)), {
      status: 201,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
