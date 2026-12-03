// Τρέχει το vitest από φάκελο με κεφαλαίο γράμμα δίσκου.
//
// Στα Windows το VS Code ανοίγει το project ως "c:\...", ενώ το Node επιλύει τα modules ως "C:\...".
// Με δύο διαφορετικές γραφές το vitest φορτώνεται δύο φορές και κανένα test δεν τρέχει
// ("Vitest failed to find the runner").
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

const upperDrive = (value) =>
  value.replace(/^[a-z]:/, (drive) => drive.toUpperCase());
const cwd = upperDrive(process.cwd());
const vitestPackage = createRequire(import.meta.url).resolve(
  "vitest/package.json",
);
const vitest = upperDrive(path.join(path.dirname(vitestPackage), "vitest.mjs"));
const { status } = spawnSync(
  process.execPath,
  [vitest, ...process.argv.slice(2)],
  { cwd, stdio: "inherit" },
);
process.exit(status ?? 1);
