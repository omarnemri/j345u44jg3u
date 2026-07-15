import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ensureSandboxFs, SANDBOX_ROOT } from "./sandboxFs";

const execFileAsync = promisify(execFile);

/**
 * A tiny allowlist of real, side-effect-free OS commands the terminal is
 * permitted to run for real (everything else stays simulated in
 * terminalSimulator.ts). Security properties this relies on:
 *
 * - `execFile` (never `exec`/`spawn` with `shell: true`) — there is no shell
 *   involved, so metacharacters like `;`, `|`, `$()`, backticks etc. in
 *   trainee input are inert; they'd just be a literal, rejected argument.
 * - Only a fixed, hardcoded argv per command is ever executed — trainee
 *   input is validated against a strict per-command allowlist of flags and
 *   is NEVER concatenated into the command string or passed through as a
 *   free-form path/argument.
 * - `cwd` is always the synthetic sandbox directory (see sandboxFs.ts) —
 *   commands never receive a path argument, so they cannot read outside it.
 * - A short timeout bounds runaway processes.
 */

type RealCommandSpec = {
  /** Validates trainee-supplied args and returns the literal argv to execute, or null to reject. */
  buildArgs(args: string[]): string[] | null;
};

const REAL_COMMANDS: Record<string, RealCommandSpec> = {
  pwd: {
    buildArgs(args) {
      return args.length === 0 ? [] : null;
    },
  },
  whoami: {
    buildArgs(args) {
      return args.length === 0 ? [] : null;
    },
  },
  ls: {
    buildArgs(args) {
      // Only bare `-l`/`-a` flags (in any combination or order across any
      // number of arguments) are allowed, no path argument. Each arg must be
      // its own valid flag cluster — e.g. `ls -l -a` and `ls -la` are both
      // fine; `ls -x`, `ls /etc`, `ls -l /etc` are rejected.
      const FLAG_PATTERN = /^-[la]+$/;
      for (const arg of args) {
        if (!FLAG_PATTERN.test(arg)) return null;
      }
      return args;
    },
  },
};

export function isRealCommand(cmd: string): boolean {
  return cmd in REAL_COMMANDS;
}

/**
 * Runs an allowlisted real command and returns its output. Never throws for
 * a failed/erroring child process — instead returns the real stderr/error
 * text so the caller can show the trainee exactly why it failed.
 */
export async function runRealCommand(
  cmd: string,
  args: string[],
): Promise<string> {
  const spec = REAL_COMMANDS[cmd];
  if (!spec) {
    return `reps: internal error: "${cmd}" is not a registered real command`;
  }

  const argv = spec.buildArgs(args);
  if (argv === null) {
    return `${cmd}: unsupported arguments for this sandboxed command\nType "help" to see available commands.`;
  }

  ensureSandboxFs();

  try {
    const { stdout, stderr } = await execFileAsync(cmd, argv, {
      cwd: SANDBOX_ROOT,
      timeout: 5000,
      windowsHide: true,
    });
    const combined = [stdout, stderr].filter(Boolean).join("\n").trimEnd();
    return combined.length > 0 ? combined : "";
  } catch (error) {
    // Surface the REAL failure reason (stderr / error message) rather than
    // a generic message, per training-terminal requirements.
    const err = error as NodeJS.ErrnoException & {
      stderr?: string;
      stdout?: string;
    };
    const detail = (err.stderr || err.stdout || err.message || String(err)).trim();
    return `${cmd}: ${detail}`;
  }
}
