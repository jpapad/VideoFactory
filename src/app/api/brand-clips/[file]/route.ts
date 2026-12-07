import { brandClipPath } from "@/server/brand-clips";
import { fileResponse } from "@/server/file-response";

/**
 * Σερβίρει ένα Intro/Outro βίντεο (μόνο intro*.mp4 / outro*.mp4 του public/assets/brand/), με
 * Range για seek. Από route και όχι στατικά, ώστε ένα αρχείο που μπήκε μετά το build να
 * σερβίρεται και στο `next start`.
 */
export async function GET(
  request: Request,
  { params }: RouteContext<"/api/brand-clips/[file]">,
) {
  const { file } = await params;
  return fileResponse(request, brandClipPath(file));
}
