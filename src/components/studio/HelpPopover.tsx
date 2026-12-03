import { ArrowRight, Lightbulb } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  getHelpTopic,
  placePopover,
  type HelpTopicId,
} from "@/lib/help-content";

/** Ανοίγει τον «Οδηγό Χρήσης» εστιασμένο σε ένα θέμα. Το δίνει το Studio. */
export const HelpGuideContext = createContext<
  ((topic?: HelpTopicId) => void) | null
>(null);

/**
 * Το «?» δίπλα σε μια λειτουργία: ανοίγει μια μικρή κάρτα με τι κάνει, πώς χρησιμοποιείται και
 * ένα tip.
 *
 * Χρησιμοποιεί το native Popover API (`popover="auto"` + `popoverTarget`):
 * - Ο browser το βάζει στο top layer, άρα φαίνεται και μέσα στα modals (<dialog>).
 * - Κλείνει με Esc, με κλικ έξω και με δεύτερο κλικ στο «?».
 * - Η θέση του υπολογίζεται με το placePopover, ώστε να μη βγαίνει από την οθόνη.
 */
export const HelpPopover = ({
  topic,
  className = "",
}: {
  topic: HelpTopicId;
  className?: string;
}) => {
  const data = getHelpTopic(topic);
  const openGuide = useContext(HelpGuideContext);
  const popoverId = `help-${topic}-${useId().replace(/[^A-Za-z0-9_-]/g, "")}`;
  const titleId = `${popoverId}-title`;
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const position = useCallback(() => {
    const popover = popoverRef.current;
    const button = buttonRef.current;
    if (!popover || !button) return;
    popover.style.maxHeight = "";
    const place = placePopover(
      button.getBoundingClientRect(),
      { width: popover.offsetWidth, height: popover.scrollHeight },
      { width: window.innerWidth, height: window.innerHeight },
    );
    popover.style.top = `${place.top}px`;
    popover.style.left = `${place.left}px`;
    popover.style.maxHeight = `${place.maxHeight}px`;
    popover.dataset.side = place.side;
    popover.style.visibility = "visible";
  }, []);

  useEffect(() => {
    const popover = popoverRef.current;
    if (!popover) return;
    // Πριν φανεί: κρυφό, ώστε να μη «πεταχτεί» για ένα καρέ στο κέντρο της οθόνης.
    const beforeToggle = (event: Event) => {
      if ((event as ToggleEvent).newState === "open") {
        popover.style.visibility = "hidden";
      }
    };
    popover.addEventListener("beforetoggle", beforeToggle);
    return () => popover.removeEventListener("beforetoggle", beforeToggle);
  }, []);

  useEffect(() => {
    if (!open) return;
    position();
    // Ακολουθεί το κουμπί όταν αλλάζει το μέγεθος της οθόνης ή γίνεται scroll (και μέσα σε modal).
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open, position]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        popoverTarget={popoverId}
        aria-label={`Βοήθεια: ${data.title}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-help={topic}
        // Μόνο να μη φτάσει το κλικ σε γονικά κουμπιά, tabs ή labels· το άνοιγμα το κάνει το popoverTarget.
        onClick={(event) => event.stopPropagation()}
        className={`inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-line-strong bg-ground text-xs font-extrabold text-muted transition-colors duration-150 hover:border-accent hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-expanded:border-accent aria-expanded:text-accent ${className}`}
      >
        ?
      </button>
      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        role="dialog"
        aria-labelledby={titleId}
        data-help-popover={topic}
        onToggle={(event) => setOpen(event.newState === "open")}
        onClick={(event) => event.stopPropagation()}
        className="fixed inset-auto m-0 w-[min(22rem,calc(100vw-1rem))] overflow-y-auto rounded-xl border border-line-strong bg-panel p-4 text-left text-sm font-normal tracking-normal text-ink normal-case shadow-2xl"
      >
        <p id={titleId} className="text-base font-extrabold">
          {data.title}
        </p>
        <p className="mt-2 text-xs font-bold tracking-wide text-muted uppercase">
          Τι κάνει
        </p>
        <p className="mt-0.5 leading-relaxed">{data.summary}</p>
        <p className="mt-3 text-xs font-bold tracking-wide text-muted uppercase">
          Πώς χρησιμοποιείται
        </p>
        <ol className="mt-1 list-decimal space-y-1 pl-5 leading-relaxed marker:font-bold marker:text-accent">
          {data.steps.map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
        {data.tip ? (
          <p
            data-help-tip
            className="mt-3 flex gap-2 rounded-lg border border-line bg-ground p-2.5 leading-relaxed"
          >
            <Lightbulb className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
            <span>
              <span className="font-bold">Tip: </span>
              {data.tip}
            </span>
          </p>
        ) : null}
        {openGuide ? (
          <button
            type="button"
            className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-md text-sm font-bold text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-accent"
            onClick={() => {
              popoverRef.current?.hidePopover();
              openGuide(topic);
            }}
          >
            Άνοιγμα πλήρους οδηγού
            <ArrowRight className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>
    </>
  );
};

/** Ένας τίτλος (ή κουμπί) με το «?» δίπλα του, στην ίδια γραμμή. */
export const WithHelp = ({
  topic,
  children,
  className = "",
}: {
  topic: HelpTopicId;
  children: React.ReactNode;
  className?: string;
}) => (
  <span className={`inline-flex items-center gap-1.5 ${className}`}>
    {children}
    <HelpPopover topic={topic} />
  </span>
);
