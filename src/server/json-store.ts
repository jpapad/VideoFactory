import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { UserFacingError } from "./http";
import { moveIntoPlace } from "./media-store";
import { projectPath } from "./paths";

// Στο globalThis, ώστε το hot reload να μη φτιάχνει δεύτερη ουρά εγγραφών ανά αρχείο.
const queues = ((
  globalThis as typeof globalThis & {
    __videoFactoryJsonQueues?: Map<string, Promise<unknown>>;
  }
).__videoFactoryJsonQueues ??= new Map());

export interface JsonStore<T> {
  read: () => Promise<T>;
  /** Διαβάζει, αλλάζει και γράφει. Οι αλλαγές μπαίνουν σε ουρά, ώστε να μη χάνει η μία την άλλη. */
  update: <R>(change: (data: T) => { data: T; result: R }) => Promise<R>;
}

/**
 * Ένα αρχείο JSON στο data/. Αρχείο που λείπει = empty. Χαλασμένο αρχείο = σφάλμα, ώστε να μην
 * το σβήσει μια επόμενη εγγραφή.
 */
export function createJsonStore<T>({
  relativePath,
  schema,
  empty,
  serialize = (data) => data,
}: {
  relativePath: `data/${string}.json`;
  schema: z.ZodType<T>;
  empty: () => T;
  serialize?: (data: T) => unknown;
}): JsonStore<T> {
  const filePath = () => projectPath(...relativePath.split("/"));

  const read = async (): Promise<T> => {
    let raw: string;
    try {
      raw = await readFile(filePath(), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return empty();
      throw error;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new UserFacingError(
        `Το ${relativePath} δεν είναι έγκυρο JSON. Διόρθωσέ το ή μετονόμασέ το για να ξεκινήσεις από την αρχή.`,
        500,
      );
    }
    const result = schema.safeParse(parsed);
    if (!result.success) {
      const issue = result.error.issues[0];
      throw new UserFacingError(
        `Το ${relativePath} δεν έχει τη σωστή μορφή (${issue.path.join(".")}: ${issue.message}).`,
        500,
      );
    }
    return result.data;
  };

  const write = async (data: T): Promise<void> => {
    const target = filePath();
    await mkdir(path.dirname(target), { recursive: true });
    const temporary = `${target}.${crypto.randomUUID()}.tmp`;
    try {
      await writeFile(
        temporary,
        `${JSON.stringify(serialize(data), null, 2)}\n`,
        "utf8",
      );
      await moveIntoPlace(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
  };

  const update = <R>(
    change: (data: T) => { data: T; result: R },
  ): Promise<R> => {
    const key = relativePath;
    const next = (queues.get(key) ?? Promise.resolve())
      .catch(() => undefined)
      .then(async () => {
        const { data, result } = change(await read());
        await write(data);
        return result;
      });
    queues.set(key, next);
    return next;
  };

  return { read, update };
}
