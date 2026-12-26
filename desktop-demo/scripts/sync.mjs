// Copy the triage engine and the sample logs from ../ci-triage, so the desktop
// app runs exactly the same code as the GitHub Action.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const here = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(here, "..", "ci-triage");
rmSync(join(here, "lib", "ci-triage"), { recursive: true, force: true });
mkdirSync(join(here, "lib", "ci-triage"), { recursive: true });
cpSync(join(src, "src"), join(here, "lib", "ci-triage", "src"), { recursive: true });
cpSync(join(src, "fixtures"), join(here, "lib", "ci-triage", "fixtures"), { recursive: true });
cpSync(join(src, "templates"), join(here, "lib", "ci-triage", "templates"), { recursive: true });
console.log("synced lib/ci-triage from ../ci-triage");
