import { isSfxSound } from "@/lib/episode-look";
import { fileResponse } from "@/server/file-response";
import { ensureSfxFile } from "@/server/sfx";

/**
 * Τα built-in ηχητικά εφέ μετάβασης. Κανονικά τα σερβίρει το Next απευθείας από το public/sfx/·
 * εδώ φτάνουν μέσω του fallback του next.config μόνο αν κάποιο λείπει, και τότε ξαναφτιάχνεται.
 * Δέχεται μόνο τα τρία γνωστά ονόματα.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/sfx/[file]">,
) {
  const { file } = await params;
  const sound = /^([a-z-]+)\.wav$/.exec(file)?.[1];
  if (!sound || !isSfxSound(sound)) {
    return new Response("Not found", { status: 404 });
  }
  return fileResponse(request, await ensureSfxFile(sound));
}
