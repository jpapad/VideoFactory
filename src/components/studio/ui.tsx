import { Check, Copy } from "lucide-react";
import {
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

/** Αντιγραφή στο πρόχειρο, με fallback για browsers χωρίς Clipboard API. */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
}

type ButtonVariant = "primary" | "secondary" | "ghost";

const VARIANTS: Record<ButtonVariant, string> = {
  // Ένα primary ανά περιοχή: το πορτοκαλί είναι για την κύρια ενέργεια.
  primary:
    "bg-accent text-ground hover:brightness-110 disabled:bg-raised disabled:text-subtle disabled:hover:brightness-100",
  secondary:
    "border border-line-strong bg-transparent text-ink hover:border-white/25 hover:bg-raised disabled:text-subtle disabled:hover:border-line-strong disabled:hover:bg-transparent",
  ghost:
    "text-ink-2 hover:bg-raised hover:text-ink disabled:text-subtle disabled:hover:bg-transparent",
};

export const Button = ({
  variant = "secondary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant }) => (
  <button
    type="button"
    className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm font-semibold transition duration-150 ${VARIANTS[variant]} ${className}`}
    {...props}
  />
);

/** Κουμπί αντιγραφής που δείχνει για λίγο «Αντιγράφηκε». */
export const CopyButton = ({
  text,
  label = "Αντιγραφή",
  compact = false,
  onCopied,
  disabled,
}: {
  text: string | (() => string);
  label?: string;
  compact?: boolean;
  onCopied?: () => void;
  disabled?: boolean;
}) => {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    await copyText(typeof text === "function" ? text() : text);
    setCopied(true);
    onCopied?.();
  };
  const icon = copied ? (
    <Check className="size-4 text-ok" aria-hidden />
  ) : (
    <Copy className="size-4" aria-hidden />
  );
  if (compact) {
    return (
      <IconButton
        label={copied ? "Αντιγράφηκε" : label}
        disabled={disabled}
        onClick={() => void copy()}
      >
        {icon}
      </IconButton>
    );
  }
  return (
    <Button disabled={disabled} onClick={() => void copy()}>
      {icon}
      <span aria-live="polite">{copied ? "Αντιγράφηκε" : label}</span>
    </Button>
  );
};

export const IconButton = ({
  label,
  className = "",
  ...props
}: Omit<ComponentProps<"button">, "aria-label"> & { label: string }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    className={`inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted transition-colors duration-150 hover:bg-raised hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-muted ${className}`}
    {...props}
  />
);

export const FieldLabel = ({
  htmlFor,
  hint,
  children,
}: {
  htmlFor?: string;
  hint?: string;
  children: ReactNode;
}) => (
  <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
    <label htmlFor={htmlFor} className="text-sm font-bold text-ink">
      {children}
    </label>
    {hint ? <span className="text-xs text-muted">{hint}</span> : null}
  </div>
);

const TONES = {
  danger: "text-danger",
  warn: "text-warn",
  ok: "text-ok",
  muted: "text-muted",
} as const;

export const Note = ({
  tone,
  icon,
  children,
}: {
  tone: keyof typeof TONES;
  icon?: ReactNode;
  children: ReactNode;
}) => (
  <p
    role={tone === "danger" ? "alert" : undefined}
    className={`flex items-start gap-2 text-sm leading-normal ${TONES[tone]} [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0`}
  >
    {icon}
    <span className="min-w-0 break-words">{children}</span>
  </p>
);
