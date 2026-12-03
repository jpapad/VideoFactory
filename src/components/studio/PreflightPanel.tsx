import { ChevronDown, CircleCheck, ShieldCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { PreflightCheck } from "@/lib/preflight";

/** Η λίστα του Pre-Flight QA: ok / warning ανά έλεγχο, με μετάβαση στη σκηνή που αφορά. */
export const PreflightPanel = ({
  checks,
  onJumpToScene,
}: {
  checks: readonly PreflightCheck[];
  onJumpToScene: (sceneId: string) => void;
}) => {
  const warnings = checks.filter((check) => check.status === "warning").length;
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <section aria-labelledby="preflight-heading" className="space-y-2">
      <h3
        id="preflight-heading"
        className="flex items-center gap-2 text-sm font-bold"
      >
        <ShieldCheck className="size-4 text-accent" aria-hidden />
        Pre-Flight QA
        <span className={`text-xs font-normal ${warnings ? "text-warn" : "text-ok"}`}>
          {warnings === 0
            ? "όλα εντάξει"
            : `${warnings} από ${checks.length} έλεγχοι με προειδοποίηση`}
        </span>
      </h3>
      <ul className="divide-y divide-line rounded-lg border border-line">
        {checks.map((check) => {
          const open = expanded === check.id;
          const hasIssues = check.issues.length > 0;
          return (
            <li key={check.id} data-preflight={check.id} data-status={check.status}>
              <button
                type="button"
                disabled={!hasIssues}
                aria-expanded={hasIssues ? open : undefined}
                onClick={() => setExpanded(open ? null : check.id)}
                className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm enabled:hover:bg-raised"
              >
                {check.status === "ok" ? (
                  <CircleCheck className="size-4 shrink-0 text-ok" aria-label="OK" />
                ) : (
                  <TriangleAlert
                    className="size-4 shrink-0 text-warn"
                    aria-label="Προειδοποίηση"
                  />
                )}
                <span className="font-bold">{check.title}</span>
                <span className="min-w-0 flex-1 truncate text-muted">
                  {check.summary}
                </span>
                {hasIssues ? (
                  <ChevronDown
                    className={`size-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`}
                    aria-hidden
                  />
                ) : null}
              </button>
              {open ? (
                <ul className="space-y-1.5 px-3 pb-3">
                  {check.issues.map((issue, index) => (
                    <li key={index} className="text-sm">
                      {issue.sceneId ? (
                        <button
                          type="button"
                          onClick={() => onJumpToScene(issue.sceneId!)}
                          className="font-bold text-accent underline-offset-2 hover:underline"
                        >
                          {issue.label}
                        </button>
                      ) : (
                        <span className="font-bold">{issue.label}</span>
                      )}
                      <span className="text-muted">: {issue.message}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
