import { FolderDown, FolderOpen, LoaderCircle, TriangleAlert } from "lucide-react";
import { useState } from "react";
import {
  downloadProjectZip,
  saveProjectFolder,
  type SavedProjectFolder,
} from "@/lib/api-client";
import { HelpPopover } from "./HelpPopover";
import { Button, CopyButton, Note } from "./ui";

const formatMegabytes = (bytes: number) =>
  `${(bytes / 1024 / 1024).toLocaleString("el-GR", { maximumFractionDigits: 1 })} MB`;

/**
 * «Export Φακέλου Έργου»: όλο το επεισόδιο σε έναν αυτοτελή φάκελο (project.json, εικόνες, ήχοι,
 * μουσική, thumbnail και MP4), ως .zip για λήψη ή ως φάκελος στον δίσκο. Ανοίγει ξανά από τη
 * Βιβλιοθήκη με «Άνοιγμα Φακέλου Έργου».
 */
export const ProjectFolderPanel = ({
  episodeId,
  beforeExport,
}: {
  episodeId: string;
  /** Αποθηκεύει πρώτα τις τελευταίες αλλαγές, ώστε ο φάκελος να είναι ενημερωμένος. */
  beforeExport: () => Promise<void>;
}) => {
  const [busy, setBusy] = useState<"zip" | "folder" | null>(null);
  const [saved, setSaved] = useState<SavedProjectFolder | null>(null);
  const [error, setError] = useState<string | null>(null);

  const download = async () => {
    setBusy("zip");
    setError(null);
    try {
      await beforeExport();
      const { blob, fileName } = await downloadProjectZip(episodeId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  };

  const writeFolder = async () => {
    setBusy("folder");
    setError(null);
    setSaved(null);
    try {
      await beforeExport();
      setSaved(await saveProjectFolder(episodeId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      aria-labelledby="project-folder-heading"
      data-project-folder
      className="space-y-3 rounded-xl border border-line bg-panel p-4"
    >
      <div className="flex items-center gap-2">
        <h2 id="project-folder-heading" className="font-extrabold">
          Export Φακέλου Έργου
        </h2>
        <HelpPopover topic="episode-library" />
      </div>
      <p className="text-sm text-muted">
        Ένας φάκελος με το <code>project.json</code> (σκηνές, κείμενα, prompts, κάρτες, φωνές,
        timeline), τις εικόνες (<code>assets/images/</code>), τους ήχους (
        <code>assets/audio/</code>), τη μουσική και το MP4 (<code>exports/</code>), αν έχει γίνει
        render. Ανοίγει ξανά από τη Βιβλιοθήκη με «Άνοιγμα Φακέλου Έργου».
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy !== null} onClick={() => void download()}>
          {busy === "zip" ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          ) : (
            <FolderDown className="size-4" aria-hidden />
          )}
          Λήψη φακέλου (.zip)
        </Button>
        <Button disabled={busy !== null} onClick={() => void writeFolder()}>
          {busy === "folder" ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
          ) : (
            <FolderOpen className="size-4" aria-hidden />
          )}
          Αποθήκευση στον δίσκο
        </Button>
      </div>
      {saved ? (
        <div className="space-y-2 rounded-lg border border-line-strong bg-raised p-3">
          <Note tone="ok">
            Ο φάκελος γράφτηκε ({saved.fileCount} αρχεία, {formatMegabytes(saved.bytes)}):
          </Note>
          <p className="font-mono text-xs break-all" data-project-folder-path>
            {saved.folder}
          </p>
          <CopyButton text={saved.folder} label="Αντιγραφή διαδρομής" />
          {saved.missing.length > 0 ? (
            <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
              Δεν βρέθηκαν στον δίσκο και λείπουν από τον φάκελο: {saved.missing.join(", ")}
            </Note>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
          {error}
        </Note>
      ) : null}
    </section>
  );
};
