import { useCallback, useRef, useState } from "react";
import { renderEpisode } from "@/lib/api-client";
import type { RenderResult, RenderStage } from "@/lib/render-events";
import type { Episode } from "@/types/episode";

export type ExportState =
  | { status: "idle" }
  | { status: "running"; stage: RenderStage; progress: number }
  | { status: "done"; result: RenderResult; episode: Episode }
  | { status: "error"; message: string };

export function useExport() {
  const [state, setState] = useState<ExportState>({ status: "idle" });
  const controller = useRef<AbortController | null>(null);

  const start = useCallback(async (episode: Episode) => {
    const current = new AbortController();
    controller.current = current;
    setState({ status: "running", stage: "browser", progress: 0 });
    try {
      const result = await renderEpisode({
        episode,
        signal: current.signal,
        onProgress: (stage, progress) =>
          setState({ status: "running", stage, progress }),
      });
      setState({ status: "done", result, episode });
    } catch (error) {
      setState(
        current.signal.aborted
          ? { status: "idle" }
          : {
              status: "error",
              message: error instanceof Error ? error.message : String(error),
            },
      );
    }
  }, []);

  const cancel = useCallback(() => controller.current?.abort(), []);

  return { state, start, cancel };
}
