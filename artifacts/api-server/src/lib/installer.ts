/**
 * Package installation for the REPs training terminal.
 *
 * Security model
 * ──────────────
 * • Packages must be on ALLOWED_PACKAGES before any spawn.
 * • Every raw command string is checked against BLOCKED_PATTERNS before
 *   reaching this module — this file is called only after that gate.
 * • Installation uses the real system package manager (apt-get preferred,
 *   nix-env as fallback). Output streams live via onChunk.
 * • After install, the binary lives in /usr/bin or ~/.nix-profile/bin.
 *   executeCommand.ts always sets PATH to include both, so the binary is
 *   immediately available for subsequent commands.
 */

import { spawn, execFileSync } from "node:child_process";

// ── Approved package list ─────────────────────────────────────────────────────

const ALLOWED_PACKAGES = new Set([
  // Network recon
  "nmap", "masscan", "hping3", "arp-scan", "netdiscover",
  // DNS / WHOIS
  "whois", "dnsutils", "bind9-utils", "host", "dig",
  // Web
  "curl", "wget", "nikto", "whatweb", "dirb", "gobuster", "wfuzz",
  // Exploitation / password
  "hydra", "john", "hashcat", "sqlmap",
  // Network utilities
  "netcat-openbsd", "ncat", "nc", "net-tools", "traceroute", "tcpdump",
  "iputils-ping", "openssh-client", "openssl",
  // OSINT
  "fierce", "amass",
  // Dev tools
  "python3", "python3-pip", "git", "vim", "nano", "jq",
  // Extras requested often
  "gcc", "make", "zip", "unzip", "file", "strace", "ltrace",
]);

/** Map apt package names → nixpkgs attribute names where they differ. */
const NIX_PACKAGE_MAP: Record<string, string> = {
  "netcat-openbsd": "netcat",
  "ncat":           "nmap",
  "nc":             "netcat",
  "dnsutils":       "bind",
  "bind9-utils":    "bind",
  "host":           "bind",
  "dig":            "bind",
  "python3":        "python3",
  "python3-pip":    "python3Packages.pip",
  "net-tools":      "nettools",
  "iputils-ping":   "iputils",
  "openssh-client": "openssh",
};

// ── Blocked command patterns ──────────────────────────────────────────────────

const BLOCKED_PATTERNS: RegExp[] = [
  // Recursive force-delete of root or home
  /rm\s+-[a-z]*r[a-z]*f[a-z]*\s*[/~]/i,
  /rm\s+-[a-z]*f[a-z]*r[a-z]*\s*[/~]/i,
  // Fork bomb
  /:\s*\(\s*\)\s*\{\s*.*\|.*:\s*&?\s*\}/,
  // Device overwrite
  />\s*\/dev\/[sh]/i,
  // Disk wipe
  /\bmkfs\b/i,
  /\bdd\b.*\bif=/i,
  // Sensitive files
  /\/etc\/(?:shadow|sudoers)/i,
  // Shutdown / reboot
  /\b(?:shutdown|reboot|halt|poweroff|init\s+0)\b/i,
  // Kill init
  /\bkill\s+-9\s+1\b/i,
  /\bpkill\s+-9\s+-1\b/i,
  // Disable core services
  /\bsystemctl\s+(?:stop|disable|mask|kill)\s+(?:ssh|sshd|networking|systemd-)/i,
  // Privilege escalation
  /\bsudo\s+su\b/i,
  /\bchmod\s+(?:[0-7]*[67][0-7]*)\s*\//i,
  // Process environment leak
  /\/proc\/self\/environ/i,
  // Interactive shell replacement (common reverse-shell pattern)
  /\bbash\s+-i\b/i,
  /\bsh\s+-i\b/i,
];

export function isBlockedCommand(command: string): boolean {
  return BLOCKED_PATTERNS.some((p) => p.test(command));
}

// ── Package name parsing ──────────────────────────────────────────────────────

export function parseAptInstall(command: string): string | null {
  const m = command
    .trim()
    .match(
      /^apt(?:-get)?\s+install\s+(?:-y\s+|--yes\s+)?([a-z0-9][a-z0-9._+\-]{0,80})(?:\s.*)?$/i,
    );
  return m ? m[1]!.toLowerCase() : null;
}

export function parseInstallCommand(command: string): string | null {
  const m = command.trim().match(/^install\s+([a-z0-9][a-z0-9._+\-]{0,63})$/i);
  return m ? m[1]!.toLowerCase() : null;
}

export function isAllowedPackage(name: string): boolean {
  return ALLOWED_PACKAGES.has(name.toLowerCase());
}

// ── Package manager detection ─────────────────────────────────────────────────

function findBinary(name: string): string | null {
  try {
    // Include nix-profile in the search path
    const home = process.env.HOME ?? "/root";
    const PATH = [
      `${home}/.nix-profile/bin`,
      "/nix/var/nix/profiles/default/bin",
      "/usr/local/bin",
      "/usr/bin",
      "/bin",
    ].join(":");
    const result = execFileSync("which", [name], {
      timeout: 3_000,
      encoding: "utf-8",
      env: { ...process.env, PATH },
    });
    return result.trim() || null;
  } catch {
    return null;
  }
}

// ── Core spawn helper ─────────────────────────────────────────────────────────

async function spawnProcess(
  binary: string,
  args: string[],
  extraEnv: Record<string, string>,
  onChunk: (chunk: string) => void,
  timeoutMs = 300_000,
): Promise<{ success: boolean }> {
  const home = process.env.HOME ?? "/root";
  return new Promise((resolve) => {
    const child = spawn(binary, args, {
      env: {
        ...process.env,
        PATH: [
          `${home}/.nix-profile/bin`,
          "/nix/var/nix/profiles/default/bin",
          "/usr/local/sbin",
          "/usr/local/bin",
          "/usr/sbin",
          "/usr/bin",
          "/sbin",
          "/bin",
        ].join(":"),
        HOME: home,
        ...extraEnv,
      },
      timeout: timeoutMs,
    });

    child.stdout.on("data", (d: Buffer) => onChunk(d.toString()));
    child.stderr.on("data", (d: Buffer) => onChunk(d.toString()));

    child.on("close", (code) => resolve({ success: code === 0 }));
    child.on("error", (err: NodeJS.ErrnoException) => {
      onChunk(`\r\nError: ${err.message}\r\n`);
      resolve({ success: false });
    });
  });
}

// ── Public: package install ───────────────────────────────────────────────────

/**
 * Installs a package using apt-get (preferred) or nix-env (fallback).
 * Streams live stdout/stderr via onChunk.
 *
 * After a successful install the binary will be on PATH for any subsequent
 * `runInShell` call in executeCommand.ts (PATH includes both /usr/bin and
 * ~/.nix-profile/bin).
 */
export async function spawnInstall(
  packageName: string,
  onChunk: (chunk: string) => void,
): Promise<{ success: boolean }> {
  // ── Try apt-get ──────────────────────────────────────────────────────────
  const aptGet = findBinary("apt-get");
  if (aptGet) {
    onChunk(
      `[REPs] Installing via apt-get: ${packageName}\r\n` +
        `[REPs] Streaming live output...\r\n\r\n`,
    );
    return spawnProcess(
      aptGet,
      ["install", "-y", "--no-install-recommends", packageName],
      { DEBIAN_FRONTEND: "noninteractive" },
      onChunk,
      300_000,
    );
  }

  // ── Try nix-env ──────────────────────────────────────────────────────────
  const nixEnv = findBinary("nix-env");
  if (nixEnv) {
    const nixAttr = NIX_PACKAGE_MAP[packageName] ?? packageName;
    // Attempt 1: attribute path (nixpkgs.foo)
    onChunk(
      `[REPs] apt-get not found — installing via nix-env: nixpkgs.${nixAttr}\r\n` +
        `[REPs] This may take a moment on first install...\r\n\r\n`,
    );
    const res1 = await spawnProcess(
      nixEnv,
      ["-iA", `nixpkgs.${nixAttr}`],
      {},
      onChunk,
      300_000,
    );
    if (res1.success) return res1;

    // Attempt 2: bare name (nix-env -i foo)
    onChunk(
      `\r\n[REPs] Attribute path failed — retrying with bare name: ${packageName}\r\n\r\n`,
    );
    return spawnProcess(nixEnv, ["-i", packageName], {}, onChunk, 300_000);
  }

  // ── No package manager ────────────────────────────────────────────────────
  onChunk(
    `\r\n\x1b[31mError: No supported package manager found on this host\x1b[0m\r\n` +
      `(tried apt-get and nix-env). The binary may already be available — ` +
      `try running "${packageName}" directly.\r\n`,
  );
  return { success: false };
}
