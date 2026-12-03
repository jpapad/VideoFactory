"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  createPreset,
  deletePreset,
  fetchPresets,
  updatePreset,
} from "@/lib/api-client";
import type { PresetInput } from "@/lib/preset-schema";
import { ALL_BUILT_IN_PRESETS } from "@/presets";
import type { ChannelPreset } from "@/types/episode";

interface PresetsState {
  /** Τα έτοιμα είναι διαθέσιμα αμέσως· τα custom προστίθενται μόλις απαντήσει ο server. */
  presets: readonly ChannelPreset[];
  loaded: boolean;
  loadError: string | null;
  create: (input: PresetInput) => Promise<ChannelPreset>;
  update: (id: string, input: PresetInput) => Promise<ChannelPreset>;
  remove: (id: string) => Promise<void>;
}

const PresetsContext = createContext<PresetsState | null>(null);

export const PresetsProvider = ({ children }: { children: ReactNode }) => {
  const [presets, setPresets] =
    useState<readonly ChannelPreset[]>(ALL_BUILT_IN_PRESETS);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchPresets()
      .then((all) => {
        if (!cancelled) setPresets(all);
      })
      .catch((error: unknown) => {
        // Τα έτοιμα presets δουλεύουν και χωρίς τον server· λείπουν μόνο τα custom.
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : String(error));
        }
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const create = useCallback(async (input: PresetInput) => {
    const preset = await createPreset(input);
    setPresets((current) => [...current, preset]);
    return preset;
  }, []);

  const update = useCallback(async (id: string, input: PresetInput) => {
    const preset = await updatePreset(id, input);
    setPresets((current) => current.map((p) => (p.id === id ? preset : p)));
    return preset;
  }, []);

  const remove = useCallback(async (id: string) => {
    await deletePreset(id);
    setPresets((current) => current.filter((p) => p.id !== id));
  }, []);

  const value = useMemo(
    () => ({ presets, loaded, loadError, create, update, remove }),
    [presets, loaded, loadError, create, update, remove],
  );
  return (
    <PresetsContext.Provider value={value}>{children}</PresetsContext.Provider>
  );
};

export function usePresets(): PresetsState {
  const state = useContext(PresetsContext);
  if (!state) throw new Error("usePresets χωρίς PresetsProvider");
  return state;
}
