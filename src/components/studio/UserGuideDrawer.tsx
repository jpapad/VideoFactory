import { CircleHelp, Lightbulb, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  groupHelpTopics,
  HELP_TOPICS,
  searchHelpTopics,
  type HelpTopicId,
} from "@/lib/help-content";
import { IconButton } from "./ui";

export const guideTopicId = (topic: HelpTopicId) => `guide-topic-${topic}`;

/** Τα θέματα του οδηγού, ανά στάδιο παραγωγής, φιλτραρισμένα από την αναζήτηση. */
export const UserGuideContent = ({
  query,
  focusTopic,
}: {
  query: string;
  focusTopic?: HelpTopicId;
}) => {
  const groups = groupHelpTopics(searchHelpTopics(query));
  if (groups.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted" data-guide-empty>
        Δεν βρέθηκε κάτι για «{query.trim()}». Δοκίμασε άλλη λέξη, π.χ. «ήχος» ή «λογότυπο».
      </p>
    );
  }
  return (
    <div className="space-y-6">
      {groups.map(({ category, topics }) => (
        <section
          key={category.id}
          aria-labelledby={`guide-stage-${category.id}`}
          data-guide-stage={category.id}
          className="space-y-3"
        >
          <h3
            id={`guide-stage-${category.id}`}
            className="text-xs font-bold tracking-wide text-muted uppercase"
          >
            {category.title}
          </h3>
          {topics.map((topic) => (
            <article
              key={topic.id}
              id={guideTopicId(topic.id)}
              tabIndex={-1}
              aria-labelledby={`${guideTopicId(topic.id)}-title`}
              data-guide-topic={topic.id}
              className={`scroll-mt-4 rounded-xl border p-4 focus-visible:outline-2 focus-visible:outline-accent ${
                topic.id === focusTopic ? "border-accent bg-raised" : "border-line bg-panel"
              }`}
            >
              <h4 id={`${guideTopicId(topic.id)}-title`} className="font-extrabold">
                {topic.title}
              </h4>
              <p className="mt-1 text-sm leading-relaxed">{topic.summary}</p>
              <p className="mt-3 text-xs font-bold tracking-wide text-muted uppercase">
                Πώς χρησιμοποιείται
              </p>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm leading-relaxed marker:font-bold marker:text-accent">
                {topic.steps.map((step, index) => (
                  <li key={index}>{step}</li>
                ))}
              </ol>
              {topic.tip ? (
                <p className="mt-3 flex gap-2 rounded-lg border border-line bg-ground p-2.5 text-sm leading-relaxed">
                  <Lightbulb className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                  <span>
                    <span className="font-bold">Tip: </span>
                    {topic.tip}
                  </span>
                </p>
              ) : null}
            </article>
          ))}
        </section>
      ))}
    </div>
  );
};

/**
 * Ο «Οδηγός Χρήσης»: slide-over από δεξιά, με native <dialog>. Ανοίγει και πάνω από ένα modal
 * (π.χ. από το «?» της Δημιουργίας από Ιδέα), παγιδεύει το focus και κλείνει με Esc.
 */
export const UserGuideDrawer = ({
  open,
  focusTopic,
  onClose,
}: {
  open: boolean;
  /** Το θέμα στο οποίο εστιάζει όταν ανοίγει από ένα «?». */
  focusTopic?: HelpTopicId;
  onClose: () => void;
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [query, setQuery] = useState("");
  // Κάθε άνοιγμα από «?» καθαρίζει την αναζήτηση, ώστε το θέμα να φαίνεται.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open && focusTopic) setQuery("");
  }

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
    if (!open) return;
    if (focusTopic) {
      const target = document.getElementById(guideTopicId(focusTopic));
      target?.scrollIntoView({ block: "start" });
      target?.focus({ preventScroll: true });
    } else {
      searchRef.current?.focus();
    }
  }, [open, focusTopic]);

  const total = searchHelpTopics(query).length;

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      data-user-guide
      className="m-0 ml-auto h-dvh max-h-none w-[min(30rem,100vw)] max-w-none overflow-hidden border-0 border-l border-line-strong bg-ground p-0 text-ink shadow-2xl transition-[translate] duration-200 ease-out backdrop:bg-black/60 starting:translate-x-full motion-reduce:transition-none"
    >
      <div className="flex h-full flex-col">
        <header className="space-y-3 border-b border-line px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 id={titleId} className="flex items-center gap-2 text-lg font-extrabold">
                <CircleHelp className="size-5 text-accent" aria-hidden />
                Οδηγός Χρήσης
              </h2>
              <p className="mt-0.5 text-sm text-muted">
                Κάθε λειτουργία του Studio, με τη σειρά της παραγωγής.
              </p>
            </div>
            <IconButton label="Κλείσιμο οδηγού" onClick={onClose}>
              <X className="size-5" aria-hidden />
            </IconButton>
          </div>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
              aria-hidden
            />
            <input
              ref={searchRef}
              type="search"
              aria-label="Αναζήτηση στον οδηγό"
              placeholder="Αναζήτηση, π.χ. συνταγή, λογότυπο, ducking"
              className="field min-h-11 pl-9"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <p className="text-xs text-muted" aria-live="polite">
            {query.trim()
              ? `${total} από ${HELP_TOPICS.length} θέματα`
              : `${HELP_TOPICS.length} θέματα`}
          </p>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <UserGuideContent query={query} focusTopic={focusTopic} />
        </div>
      </div>
    </dialog>
  );
};
