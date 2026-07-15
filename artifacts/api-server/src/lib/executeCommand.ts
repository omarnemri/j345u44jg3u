import { spawn } from "node:child_process";
import { eq } from "drizzle-orm";
import { db, commandLogsTable, usersTable, type User } from "@workspace/db";
import {
  isBlockedCommand,
  isAllowedPackage,
  parseAptInstall,
  parseInstallCommand,
  spawnInstall,
} from "./installer";
import { logger } from "./logger";

// ── Constants ─────────────────────────────────────────────────────────────────

const SHOW_TOOLS_ALIASES = new Set(["show tools", "tools", "list tools"]);

/**
 * Full PATH passed to every real shell invocation.
 * Includes the user's nix-profile (where nix-env installs binaries) so
 * tools installed during this session are immediately available.
 */
function buildPath(): string {
  const home = process.env.HOME ?? "/root";
  return [
    `${home}/.nix-profile/bin`,
    `${home}/.local/bin`,
    "/nix/var/nix/profiles/default/bin",
    "/usr/local/sbin",
    "/usr/local/bin",
    "/usr/sbin",
    "/usr/bin",
    "/sbin",
    "/bin",
  ].join(":");
}

const HELP_TEXT = [
  "REPs terminal — real sandboxed Linux shell",
  "",
  "  BUILT-IN COMMANDS:",
  "  install <pkg>              install a security tool (tracked in your toolkit)",
  "  apt-get install <pkg> -y   same, explicit apt form",
  "  show tools                 list your installed toolkit",
  "  help                       show this message",
  "  clear                      clear the terminal",
  "",
  "  REAL SHELL (everything else runs directly):",
  "  ls, pwd, whoami, id, uname -a",
  "  curl, wget, git, python3, pip",
  "  nmap, whois, nikto, gobuster, hydra, sqlmap  (install first)",
  "  ping, traceroute, dig, nslookup, netstat, ss",
  "  cat, grep, find, awk, sed, jq, openssl, ssh",
  "",
  "  BLOCKED (security policy):",
  "  rm -rf / or ~, dd, mkfs, sudo su, fork bombs",
  "  /etc/shadow, /etc/sudoers, shutdown, reboot",
  "",
  "All commands are permanently logged. Installed tools persist across logins.",
].join("\n");

// ── DB helpers ────────────────────────────────────────────────────────────────

async function getInstalledTools(userId: number): Promise<string[]> {
  const [row] = await db
    .select({ installedTools: usersTable.installedTools })
    .from(usersTable)
    .where(eq(usersTable.id, userId));
  return row?.installedTools ?? [];
}

function formatToolsList(tools: string[]): string {
  if (tools.length === 0) {
    return (
      "No tools installed yet.\n" +
      'Use "install <tool>" or "apt-get install <tool> -y" to add one to your persistent toolkit.'
    );
  }
  return [
    `Installed tools (${tools.length}):`,
    ...tools.map((t) => `  - ${t}`),
    "",
    'Run any tool directly — e.g. "nmap 127.0.0.1" or "whois example.com"',
  ].join("\n");
}

// ── Real shell runner ─────────────────────────────────────────────────────────

/**
 * Runs `command` inside a real bash shell with an expanded PATH that
 * includes the nix profile, so tools installed via nix-env are immediately
 * reachable. stdout and stderr both stream via onChunk as they arrive.
 */
async function runInShell(
  command: string,
  onChunk: (chunk: string) => void,
  timeoutMs = 60_000,
): Promise<void> {
  return new Promise((resolve) => {
    const child = spawn("/bin/bash", ["-c", command], {
      env: {
        ...process.env,
        PATH:              buildPath(),
        DEBIAN_FRONTEND:   "noninteractive",
        TERM:              "xterm-256color",
        HOME:              process.env.HOME ?? "/root",
        LANG:              "en_US.UTF-8",
      },
      cwd:     process.env.HOME ?? "/tmp",
      timeout: timeoutMs,
    });

    child.stdout.on("data", (d: Buffer) => onChunk(d.toString()));
    child.stderr.on("data", (d: Buffer) => onChunk(d.toString()));

    child.on("close", (_code, signal) => {
      if (signal === "SIGTERM") {
        onChunk("\r\n\x1b[33m[REPs] Process timed out (60s limit).\x1b[0m\r\n");
      }
      resolve();
    });

    child.on("error", (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") {
        onChunk("bash: /bin/bash: No such file or directory\r\n");
      } else {
        onChunk(`Error spawning process: ${err.message}\r\n`);
      }
      resolve();
    });
  });
}

// ── Package install handler ───────────────────────────────────────────────────

async function handleInstall(
  user: User,
  pkgName: string,
  onChunk: (chunk: string) => void,
): Promise<void> {
  if (!isAllowedPackage(pkgName)) {
    onChunk(
      `install: "${pkgName}" is not in the REPs approved package list.\n` +
        `Only security/recon tools may be installed. Type "help" for the list.\n`,
    );
    return;
  }

  const current = await getInstalledTools(user.id);
  if (current.includes(pkgName)) {
    onChunk(
      `${pkgName}: already installed in your toolkit.\n` +
        `Run "show tools" to view your full toolkit or run "${pkgName} --help" to use it.\n`,
    );
    return;
  }

  const { success } = await spawnInstall(pkgName, onChunk);

  if (success) {
    const updated = [...current, pkgName];
    await db
      .update(usersTable)
      .set({ installedTools: updated })
      .where(eq(usersTable.id, user.id));
    onChunk(
      `\r\n\x1b[32m[REPs] ${pkgName} installed and ready.\x1b[0m\r\n` +
        `\x1b[32m[REPs] Toolkit updated (${updated.length} package${updated.length === 1 ? "" : "s"}). ` +
        `Run "${pkgName} --help" or "${pkgName} -h" to start using it.\x1b[0m\r\n`,
    );
  } else {
    onChunk(
      `\r\n\x1b[31m[REPs] ${pkgName} installation failed. Binary may not be available on this host.\x1b[0m\r\n`,
    );
  }
}

// ── Main dispatch ─────────────────────────────────────────────────────────────

/**
 * Resolves every command to the right execution path.
 *
 * Priority:
 *  1. Blocked-command safety check            → hard reject
 *  2. "help" / "clear"                        → REPs built-in (no shell)
 *  3. apt-get install / install <pkg>         → install pipeline + DB sync
 *  4. show tools / list tools                 → DB read
 *  5. Everything else                         → real bash shell (streaming)
 *
 * Step 5 is intentionally permissive: curl, wget, git, nmap, python3,
 * ping, dig, etc. all run for real. If the binary is missing the shell
 * reports "command not found" — the same behaviour as any Linux terminal.
 */
async function dispatch(
  user: User,
  rawCommand: string,
  onChunk: (chunk: string) => void,
): Promise<void> {
  const trimmed = rawCommand.trim();
  if (!trimmed) return;

  const lower = trimmed.toLowerCase();

  // 1. Security wall — check before any parsing
  if (isBlockedCommand(trimmed)) {
    onChunk(
      `\x1b[31mAccess Denied: Restricted Command.\x1b[0m\n` +
        `This command matches a blocked security pattern and will not be executed.\n` +
        `Destructive filesystem, privilege-escalation, and fork-bomb commands are disabled.\n`,
    );
    return;
  }

  // 2. REPs built-ins (no shell needed)
  if (lower === "help" || lower === "--help" || lower === "-h") {
    onChunk(HELP_TEXT);
    return;
  }
  if (lower === "clear" || lower === "cls") {
    onChunk("\x1bc");
    return;
  }

  // 3. Package installation
  const aptPkg = parseAptInstall(trimmed);
  if (aptPkg !== null) {
    await handleInstall(user, aptPkg, onChunk);
    return;
  }
  const installPkg = parseInstallCommand(trimmed);
  if (installPkg !== null) {
    await handleInstall(user, installPkg, onChunk);
    return;
  }

  // 4. Toolkit listing
  if (SHOW_TOOLS_ALIASES.has(lower)) {
    onChunk(formatToolsList(await getInstalledTools(user.id)));
    return;
  }

  // 5. Real shell — everything else (curl, wget, git, nmap, ping, etc.)
  //    Install commands above are long-running; give them 5 minutes.
  await runInShell(trimmed, onChunk, 60_000);
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Streaming execution pipeline used by the WebSocket co-op terminal.
 * Inserts a forensic log BEFORE execution and updates it with accumulated
 * output when the command completes.
 */
export async function executeAndStreamCommand(
  user: User,
  rawCommand: string,
  ipAddress: string,
  onChunk: (chunk: string) => void,
  roomId?: number | null,
): Promise<{ createdAt: Date }> {
  const [log] = await db
    .insert(commandLogsTable)
    .values({
      userId:    user.id,
      username:  user.username,
      command:   rawCommand,
      output:    "",
      ipAddress,
      roomId:    roomId ?? null,
    })
    .returning();

  logger.info(
    { userId: user.id, username: user.username, command: rawCommand },
    "Terminal command received and logged",
  );

  const chunks: string[] = [];
  const wrapped = (chunk: string) => {
    chunks.push(chunk);
    onChunk(chunk);
  };

  await dispatch(user, rawCommand, wrapped);

  await db
    .update(commandLogsTable)
    .set({ output: chunks.join("") })
    .where(eq(commandLogsTable.id, log!.id));

  return { createdAt: log!.createdAt };
}

/**
 * Non-streaming wrapper used by the REST endpoint (POST /terminal/execute).
 */
export async function executeAndLogCommand(
  user: User,
  rawCommand: string,
  ipAddress: string,
  roomId?: number | null,
): Promise<{ output: string; createdAt: Date }> {
  const chunks: string[] = [];
  const { createdAt } = await executeAndStreamCommand(
    user,
    rawCommand,
    ipAddress,
    (chunk) => chunks.push(chunk),
    roomId,
  );
  return { output: chunks.join(""), createdAt };
}
