import fs from "node:fs";
import path from "node:path";
import os from "node:os";

/**
 * Filesystem sandbox for the small set of REAL commands the terminal is
 * allowed to execute (see realCommandRunner.ts). Real commands only ever
 * run with this directory as their cwd, and never receive a user-supplied
 * path argument — so there is no way to `ls`/`pwd` your way into the actual
 * application source, secrets, or the rest of the container filesystem.
 *
 * The directory is seeded with harmless decoy files so `ls -la` has
 * training-flavored content to show instead of being empty.
 */
export const SANDBOX_ROOT = path.join(os.tmpdir(), "reps-sandbox");

const DECOY_FILES: Record<string, string> = {
  "readme.txt":
    "Welcome to the REPs training sandbox.\nThis directory is a simulated target filesystem for exercises.\n",
  "notes/recon-checklist.txt":
    "1. Enumerate DNS records\n2. Identify open ports\n3. Fingerprint services\n4. Document findings\n",
  "notes/todo.txt": "- rotate lab credentials\n- patch training VM\n- review last week's logs\n",
};

export function ensureSandboxFs(): void {
  fs.mkdirSync(SANDBOX_ROOT, { recursive: true });

  for (const [relPath, contents] of Object.entries(DECOY_FILES)) {
    const fullPath = path.join(SANDBOX_ROOT, relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    if (!fs.existsSync(fullPath)) {
      fs.writeFileSync(fullPath, contents);
    }
  }
}
