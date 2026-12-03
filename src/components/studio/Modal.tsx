import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import type { HelpTopicId } from "@/lib/help-content";
import { HelpPopover } from "./HelpPopover";
import { IconButton } from "./ui";

/**
 * Παράθυρο πάνω από το Studio, με το native <dialog>: παγιδεύει το focus, κλείνει με Esc
 * και με κλικ έξω από το περιεχόμενο.
 */
export const Modal = ({
  open,
  onClose,
  title,
  description,
  footer,
  help,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  footer?: ReactNode;
  /** Θέμα βοήθειας: «?» δίπλα στον τίτλο. */
  help?: HelpTopicId;
  children: ReactNode;
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // Το focus στο πρώτο πεδίο που μετρά, όχι στο κουμπί κλεισίματος.
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(46rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line-strong bg-panel p-0 text-ink shadow-2xl backdrop:bg-black/75"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
        <header className="flex items-start gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 id={titleId} className="text-lg font-extrabold">
                {title}
              </h2>
              {help ? <HelpPopover topic={help} /> : null}
            </div>
            {description ? (
              <p className="mt-0.5 text-sm text-muted">{description}</p>
            ) : null}
          </div>
          <IconButton label="Κλείσιμο" onClick={onClose}>
            <X className="size-5" aria-hidden />
          </IconButton>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {children}
        </div>
        {footer ? (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">
            {footer}
          </footer>
        ) : null}
      </div>
    </dialog>
  );
};
