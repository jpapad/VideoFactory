import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { UserFacingError } from "./http";
import { mediaPath, type MediaFolder } from "./paths";

/** Αντικατάσταση αρχείου που στα Windows μπορεί να το κρατά ανοιχτό ένας player. */
export async function moveIntoPlace(from: string, to: string): Promise<void> {
  try {
    await rename(from, to);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EPERM" || code === "EBUSY" || code === "EACCES") {
      throw new UserFacingError(
        `Το αρχείο ${path.basename(to)} είναι ανοιχτό σε άλλο πρόγραμμα. Κλείσε το και δοκίμασε ξανά.`,
        409,
        { cause: error },
      );
    }
    throw error;
  }
}

/**
 * Γράφει το [id].[extension] και σβήνει παλιότερη εκδοχή με άλλη κατάληξη.
 * Το ?v= αλλάζει σε κάθε εγγραφή, ώστε ο browser να μην παίζει το παλιό αρχείο.
 */
export async function saveMedia({
  folder,
  id,
  extension,
  otherExtensions,
  data,
}: {
  folder: MediaFolder;
  id: string;
  extension: string;
  otherExtensions: readonly string[];
  data: Uint8Array;
}): Promise<string> {
  const fileName = `${id}.${extension}`;
  const target = mediaPath(folder, fileName);
  if (!target) throw new UserFacingError("Μη έγκυρο όνομα αρχείου.");

  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  try {
    await writeFile(temporary, data);
    await moveIntoPlace(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }

  for (const other of otherExtensions) {
    if (other === extension) continue;
    const stale = mediaPath(folder, `${id}.${other}`);
    if (stale) await rm(stale, { force: true }).catch(() => undefined);
  }
  return `/${folder}/${fileName}?v=${Date.now()}`;
}
