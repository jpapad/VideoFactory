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
  createPronunciationRule,
  deletePronunciationRule,
  fetchPronunciationRules,
  updatePronunciationRule,
} from "@/lib/api-client";
import type {
  PronunciationRule,
  PronunciationRuleInput,
} from "@/types/pronunciation";

interface PronunciationState {
  /** null όσο φορτώνει το λεξικό. */
  rules: PronunciationRule[] | null;
  loadError: string | null;
  create: (input: PronunciationRuleInput) => Promise<void>;
  update: (rule: PronunciationRule) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

const PronunciationContext = createContext<PronunciationState | null>(null);

/** Το λεξικό προφοράς για όλο το Studio: φορτώνεται μία φορά από τον server. */
export const PronunciationProvider = ({
  children,
}: {
  children: ReactNode;
}) => {
  const [rules, setRules] = useState<PronunciationRule[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchPronunciationRules()
      .then((loaded) => {
        if (!cancelled) setRules(loaded);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // Χωρίς λεξικό το Studio δουλεύει κανονικά· ο ήχος απλώς φτιάχνεται χωρίς αντικαταστάσεις.
        setLoadError(error instanceof Error ? error.message : String(error));
        setRules([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const create = useCallback(async (input: PronunciationRuleInput) => {
    const rule = await createPronunciationRule(input);
    setRules((current) => [...(current ?? []), rule]);
  }, []);

  const update = useCallback(async (rule: PronunciationRule) => {
    const saved = await updatePronunciationRule(rule);
    setRules((current) =>
      (current ?? []).map((r) => (r.id === saved.id ? saved : r)),
    );
  }, []);

  const remove = useCallback(async (id: string) => {
    await deletePronunciationRule(id);
    setRules((current) => (current ?? []).filter((r) => r.id !== id));
  }, []);

  const value = useMemo(
    () => ({ rules, loadError, create, update, remove }),
    [rules, loadError, create, update, remove],
  );
  return (
    <PronunciationContext.Provider value={value}>
      {children}
    </PronunciationContext.Provider>
  );
};

export function usePronunciations(): PronunciationState {
  const state = useContext(PronunciationContext);
  if (!state) throw new Error("usePronunciations χωρίς PronunciationProvider");
  return state;
}
