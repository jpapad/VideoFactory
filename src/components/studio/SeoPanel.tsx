import { ChevronDown, Download, Megaphone } from "lucide-react";
import type { ReactNode } from "react";
import type { Episode } from "@/types/episode";
import { Button, CopyButton } from "./ui";

/** Η περιγραφή του YouTube μαζί με το attribution της μουσικής, αν χρειάζεται. */
export function buildYoutubeDescription(episode: Episode): string {
  const description = episode.seo?.description.trim() ?? "";
  const attribution = episode.backgroundMusic?.attribution?.trim();
  return [description, attribution].filter(Boolean).join("\n\n");
}

function downloadMarkdown(fileName: string, markdown: string): void {
  const url = URL.createObjectURL(
    new Blob([markdown], { type: "text/markdown;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

const Block = ({
  title,
  copy,
  children,
}: {
  title: string;
  copy?: string;
  children: ReactNode;
}) => (
  <div className="space-y-1.5">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-sm font-bold">{title}</h3>
      {copy ? (
        <CopyButton compact label={`Αντιγραφή: ${title}`} text={copy} />
      ) : null}
    </div>
    {children}
  </div>
);

/** SEO & Web Article Pack: ό,τι χρειάζεται για να ανέβει το βίντεο και το άρθρο. */
export const SeoPanel = ({ episode }: { episode: Episode }) => {
  const seo = episode.seo;
  if (!seo) return null;
  const description = buildYoutubeDescription(episode);
  const tags = seo.tags.join(", ");

  return (
    <details className="group rounded-xl border border-line bg-panel">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 font-extrabold">
        <Megaphone className="size-4 text-accent" aria-hidden />
        SEO & Web Article Pack
        <ChevronDown
          className="ml-auto size-4 text-muted transition-transform duration-150 group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="space-y-5 border-t border-line p-4">
        {seo.youtubeTitles.length > 0 ? (
          <Block title="Τίτλοι YouTube">
            <ul className="space-y-1">
              {seo.youtubeTitles.map((title) => (
                <li
                  key={title}
                  className="flex items-center gap-2 rounded-lg border border-line bg-ground py-1 pr-1 pl-3 text-sm"
                >
                  <span className="min-w-0 flex-1 break-words">{title}</span>
                  <span className="text-xs text-muted tabular-nums">
                    {title.length}
                  </span>
                  <CopyButton compact label="Αντιγραφή τίτλου" text={title} />
                </li>
              ))}
            </ul>
          </Block>
        ) : null}

        <Block title="Περιγραφή" copy={description}>
          <pre className="max-h-48 overflow-y-auto rounded-lg border border-line bg-ground p-3 font-sans text-sm whitespace-pre-wrap">
            {description}
          </pre>
          {episode.backgroundMusic?.attribution ? (
            <p className="text-xs text-muted">
              Περιέχει το attribution της μουσικής.
            </p>
          ) : null}
        </Block>

        {seo.tags.length > 0 ? (
          <Block title="Tags" copy={tags}>
            <p className="text-sm text-muted">
              {seo.tags.length} tags · {tags.length} / 500 χαρακτήρες
            </p>
          </Block>
        ) : null}

        {seo.thumbnailPrompt ? (
          <Block title="Thumbnail prompt" copy={seo.thumbnailPrompt}>
            <p className="rounded-lg border border-line bg-ground p-3 font-mono text-xs">
              {seo.thumbnailPrompt}
            </p>
          </Block>
        ) : null}

        {seo.blogArticleMarkdown ? (
          <Block title="Άρθρο (Markdown)" copy={seo.blogArticleMarkdown}>
            <pre className="max-h-64 overflow-y-auto rounded-lg border border-line bg-ground p-3 font-mono text-xs whitespace-pre-wrap">
              {seo.blogArticleMarkdown}
            </pre>
            <Button
              onClick={() =>
                downloadMarkdown(
                  `${episode.id}.md`,
                  seo.blogArticleMarkdown ?? "",
                )
              }
            >
              <Download className="size-4" aria-hidden />
              Λήψη .md
            </Button>
          </Block>
        ) : null}
      </div>
    </details>
  );
};
