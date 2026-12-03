/** Το πρωτόκολλο του POST /api/render όταν ζητηθεί application/x-ndjson. */
export const NDJSON_MIME = "application/x-ndjson";

export type RenderStage = "browser" | "bundling" | "rendering" | "encoding";

export interface RenderResult {
  url: string;
  fileName: string;
  durationInSeconds: number;
  sizeInBytes: number;
}

export type RenderEvent =
  | { type: "progress"; stage: RenderStage; progress: number }
  | { type: "done"; result: RenderResult }
  | { type: "error"; error: string };
