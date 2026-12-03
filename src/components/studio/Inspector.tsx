import { useRef, type KeyboardEvent, type ReactNode } from "react";

export const INSPECTOR_TABS = ["scene", "style", "audio", "export"] as const;
export type InspectorTab = (typeof INSPECTOR_TABS)[number];

const LABELS: Record<InspectorTab, string> = {
  scene: "Σκηνή",
  style: "Στυλ",
  audio: "Ήχος",
  export: "QA & Export",
};

/**
 * Η δεξιά στήλη: μία καρτέλα τη φορά. Όλα τα panels μένουν mounted (τα άλλα κρυφά), ώστε ένα
 * export που τρέχει ή ένα κομμάτι μουσικής να μη χάνουν την κατάστασή τους όταν αλλάζει καρτέλα.
 */
export const Inspector = ({
  tab,
  onTab,
  warnings,
  panels,
}: {
  tab: InspectorTab;
  onTab: (tab: InspectorTab) => void;
  /** Προειδοποιήσεις του Pre-Flight QA, ως badge στην καρτέλα. */
  warnings: number;
  panels: Record<InspectorTab, ReactNode>;
}) => {
  const tabRefs = useRef<Partial<Record<InspectorTab, HTMLButtonElement | null>>>({});

  // Βέλη αριστερά/δεξιά, Home/End: όπως ορίζει το ARIA για tablist.
  const onKeyDown = (event: KeyboardEvent) => {
    const index = INSPECTOR_TABS.indexOf(tab);
    const next =
      event.key === "ArrowRight"
        ? INSPECTOR_TABS[(index + 1) % INSPECTOR_TABS.length]
        : event.key === "ArrowLeft"
          ? INSPECTOR_TABS[(index - 1 + INSPECTOR_TABS.length) % INSPECTOR_TABS.length]
          : event.key === "Home"
            ? INSPECTOR_TABS[0]
            : event.key === "End"
              ? INSPECTOR_TABS[INSPECTOR_TABS.length - 1]
              : null;
    if (!next) return;
    event.preventDefault();
    onTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <aside
      aria-label="Inspector"
      className="flex min-h-0 flex-col border-line bg-panel lg:border-l"
    >
      <div
        role="tablist"
        aria-label="Inspector"
        onKeyDown={onKeyDown}
        className="flex gap-0.5 overflow-x-auto border-b border-line px-2.5"
      >
        {INSPECTOR_TABS.map((id) => {
          const selected = id === tab;
          return (
            <button
              key={id}
              ref={(element) => {
                tabRefs.current[id] = element;
              }}
              type="button"
              role="tab"
              id={`inspector-tab-${id}`}
              aria-selected={selected}
              aria-controls={`inspector-panel-${id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onTab(id)}
              className={`inline-flex min-h-[46px] shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-[13px] transition-colors duration-150 ${
                selected
                  ? "border-accent font-bold text-ink"
                  : "border-transparent font-semibold text-muted hover:text-ink"
              }`}
            >
              {LABELS[id]}
              {id === "export" && warnings > 0 ? (
                <span
                  className="inline-flex size-[18px] items-center justify-center rounded-full bg-warn/16 text-[11px] font-bold text-amber-300"
                  aria-label={`${warnings} προειδοποιήσεις`}
                >
                  {warnings}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {INSPECTOR_TABS.map((id) => (
        <div
          key={id}
          role="tabpanel"
          id={`inspector-panel-${id}`}
          aria-labelledby={`inspector-tab-${id}`}
          hidden={id !== tab}
          // relative: τα sr-only inputs (absolute) μένουν μέσα στο scroll της καρτέλας, όχι στη σελίδα.
          className="relative min-h-0 flex-1 space-y-4 overflow-y-auto p-4"
        >
          {panels[id]}
        </div>
      ))}
    </aside>
  );
};
