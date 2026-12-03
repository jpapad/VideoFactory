"use client";

import { LoaderCircle } from "lucide-react";
import dynamic from "next/dynamic";

/** Μόνο στον browser: το Studio διαβάζει localStorage και το Player χρειάζεται DOM. */
export const StudioLoader = dynamic(
  () => import("./Studio").then((module) => module.Studio),
  {
    ssr: false,
    loading: () => (
      <div
        role="status"
        className="flex min-h-dvh items-center justify-center gap-3 text-muted"
      >
        <LoaderCircle className="size-5 animate-spin" aria-hidden />
        Φόρτωση του Studio…
      </div>
    ),
  },
);
