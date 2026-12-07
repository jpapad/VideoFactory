import { useCallback, useEffect, useState } from "react";
import { fetchBrandClips } from "@/lib/api-client";
import type { BrandClipStatuses } from "@/lib/brand-clips";
import type { AspectRatio } from "@/types/episode";

/**
 * Ποια Intro/Outro βίντεο υπάρχουν στο public/assets/brand/ για τις αναλογίες του καναλιού.
 * Ελέγχει ξανά όταν αλλάζουν οι αναλογίες, όταν το παράθυρο ξαναπάρει focus (μόλις αντιγράφηκε
 * ένα αρχείο) και με το refresh. Χωρίς σύνδεση: null, και το Preview παίζει χωρίς clips.
 */
export function useBrandClips(aspectRatio: AspectRatio) {
  const [statuses, setStatuses] = useState<BrandClipStatuses | null>(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    fetchBrandClips(aspectRatio, controller.signal).then(
      (next) =>
        // Ίδια απάντηση: ίδιο αντικείμενο, ώστε ο Player να μην ξαναφορτώνει.
        setStatuses((previous) =>
          previous && JSON.stringify(previous) === JSON.stringify(next) ? previous : next,
        ),
      () => undefined,
    );
    return () => controller.abort();
  }, [aspectRatio, version]);

  useEffect(() => {
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  return { statuses, refresh };
}
