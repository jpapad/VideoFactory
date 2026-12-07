import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  createSeries as apiCreateSeries,
  deleteSeries as apiDeleteSeries,
  fetchSeries,
  updateSeries as apiUpdateSeries,
} from "@/lib/api-client";
import type { SeriesInput } from "@/lib/series";
import { seriesForChannel } from "@/lib/series";
import type { PresetId, Series } from "@/types/episode";

// Μία λίστα σειρών για όλο το Studio (top bar, Ιδέα, Βιβλιοθήκη): μια αλλαγή φαίνεται παντού.
let all: Series[] = [];
let loaded = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const EMPTY: Series[] = [];

function emit() {
  for (const listener of listeners) listener();
}

function load(force = false): Promise<void> {
  if (loading && !force) return loading;
  loading = fetchSeries().then(
    (series) => {
      all = series;
      loaded = true;
      emit();
    },
    () => {
      // Χωρίς σύνδεση: το Studio δουλεύει κανονικά, απλώς χωρίς σειρές.
      loading = null;
    },
  );
  return loading;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/**
 * Οι σειρές ενός καναλιού: φορτώνουν μόλις επιλεγεί το κανάλι, με δημιουργία, αλλαγή και
 * διαγραφή. Χωρίς channelId: όλες οι σειρές.
 */
export function useSeries(channelId?: PresetId) {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => all,
    () => EMPTY,
  );
  useEffect(() => {
    void load();
  }, []);

  const create = useCallback(async (channel: PresetId, input: SeriesInput) => {
    const created = await apiCreateSeries(channel, input);
    all = [...all, created];
    emit();
    return created;
  }, []);

  const update = useCallback(async (id: string, input: SeriesInput) => {
    const updated = await apiUpdateSeries(id, input);
    all = all.map((series) => (series.id === id ? updated : series));
    emit();
    return updated;
  }, []);

  const remove = useCallback(async (id: string) => {
    const result = await apiDeleteSeries(id);
    all = all.filter((series) => series.id !== id);
    emit();
    return result;
  }, []);

  return {
    /** Οι σειρές του καναλιού (ή όλες), αλφαβητικά. */
    series: channelId ? seriesForChannel(snapshot, channelId) : snapshot,
    all: snapshot,
    loaded,
    create,
    update,
    remove,
    reload: () => load(true),
  };
}
