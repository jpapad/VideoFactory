// Μεταφορά του επεισοδίου που αποθήκευαν τα Milestones 1–4 στο localStorage στη βιβλιοθήκη του
// δίσκου. Γίνεται μία φορά και δεν σβήνει ποτέ δουλειά: το αρχικό JSON μένει ως αντίγραφο
// ασφαλείας, και αν κάτι αποτύχει όλα μένουν όπως ήταν για την επόμενη προσπάθεια.
import type { Episode } from "../types/episode";
import { episodeSchema } from "./episode-schema";

export const LEGACY_EPISODE_KEY = "videofactory:episode";
/** Εδώ το έβαζε ήδη το Milestone 1 όταν δεν διαβαζόταν. */
export const LEGACY_UNREADABLE_KEY = "videofactory:episode:unreadable";
export const LEGACY_BACKUP_KEY = "videofactory:episode:before-library";
export const MIGRATION_DONE_KEY = "videofactory:library-migrated";
export const ACTIVE_EPISODE_KEY = "videofactory:active-episode";

export type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type MigrationResult =
  | { status: "none" }
  | { status: "migrated"; episodeId: string }
  | { status: "unreadable" };

/**
 * - Ήδη έγινε ή δεν υπάρχει τίποτα: { status: "none" }.
 * - Χαλασμένο JSON: κρατιέται στο LEGACY_UNREADABLE_KEY και δεν ξαναδοκιμάζεται.
 * - Επιτυχία: το αρχικό μένει στο LEGACY_BACKUP_KEY και το κλειδί του M1 σβήνει.
 * - Αποτυχία του server: τίποτα δεν αλλάζει (ξαναδοκιμάζει στο επόμενο άνοιγμα) και το
 *   σφάλμα φτάνει σε αυτόν που καλεί.
 */
export async function migrateLegacyEpisode(
  storage: KeyValueStorage,
  importEpisode: (episode: Episode) => Promise<Episode>,
): Promise<MigrationResult> {
  let raw: string | null;
  try {
    if (storage.getItem(MIGRATION_DONE_KEY)) return { status: "none" };
    raw = storage.getItem(LEGACY_EPISODE_KEY);
  } catch {
    // Χωρίς πρόσβαση στο localStorage (π.χ. αυστηρό private mode) δεν υπάρχει τι να μεταφερθεί.
    return { status: "none" };
  }
  if (!raw) {
    storage.setItem(MIGRATION_DONE_KEY, new Date().toISOString());
    return { status: "none" };
  }

  let episode: Episode;
  try {
    episode = episodeSchema.parse(JSON.parse(raw));
  } catch {
    storage.setItem(LEGACY_UNREADABLE_KEY, raw);
    storage.removeItem(LEGACY_EPISODE_KEY);
    storage.setItem(MIGRATION_DONE_KEY, new Date().toISOString());
    return { status: "unreadable" };
  }

  const imported = await importEpisode(episode);
  storage.setItem(LEGACY_BACKUP_KEY, raw);
  storage.removeItem(LEGACY_EPISODE_KEY);
  storage.setItem(MIGRATION_DONE_KEY, new Date().toISOString());
  storage.setItem(ACTIVE_EPISODE_KEY, imported.id);
  return { status: "migrated", episodeId: imported.id };
}
