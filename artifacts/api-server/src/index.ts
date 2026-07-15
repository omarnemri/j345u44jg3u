import { createServer } from "node:http";
import { execFile, execSync } from "node:child_process";
import app from "./app";
import { attachRealtime } from "./lib/realtime";
import { logger } from "./lib/logger";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error("PORT environment variable is required but was not provided.");
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// ── Environment bootstrap ─────────────────────────────────────────────────────
// Runs once at startup. Checks for essential utilities (curl, wget, git) and
// silently installs any that are missing via the available package manager.
// Does NOT block the HTTP server from starting.

const HOME = process.env.HOME ?? "/root";
const NIX_BIN = `${HOME}/.nix-profile/bin`;
const SYSTEM_PATH = [
  NIX_BIN,
  "/nix/var/nix/profiles/default/bin",
  "/usr/local/bin",
  "/usr/bin",
  "/bin",
].join(":");

function isBinaryAvailable(name: string): boolean {
  try {
    execSync(`which ${name}`, {
      env: { ...process.env, PATH: SYSTEM_PATH },
      timeout: 3_000,
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

function findPackageManager(): "apt-get" | "nix-env" | null {
  // Prefer nix-env — on Replit NixOS we run without root, so apt-get's dpkg
  // lock will always be inaccessible even when the binary is present.
  if (isBinaryAvailable("nix-env"))  return "nix-env";
  if (isBinaryAvailable("apt-get"))  return "apt-get";
  return null;
}

/** Maps tool name → nix attribute when they differ */
const NIX_ATTRS: Record<string, string> = {
  wget: "wget",
  curl: "curl",
  git:  "git",
};

async function bootstrapEnvironment(): Promise<void> {
  const missing = (["curl", "wget", "git"] as const).filter(
    (t) => !isBinaryAvailable(t),
  );

  if (missing.length === 0) {
    logger.info("Bootstrap: curl, wget, git all present — nothing to install");
    return;
  }

  logger.info({ missing }, "Bootstrap: essential utilities missing — attempting install");

  const pm = findPackageManager();

  if (!pm) {
    logger.warn(
      "Bootstrap: no package manager found (tried apt-get, nix-env) — " +
        "curl/wget/git may be unavailable until manually installed",
    );
    return;
  }

  if (pm === "apt-get") {
    await new Promise<void>((resolve) => {
      execFile(
        "apt-get",
        ["install", "-y", "--no-install-recommends", ...missing],
        {
          env: { ...process.env, DEBIAN_FRONTEND: "noninteractive", PATH: SYSTEM_PATH },
          timeout: 300_000,
        },
        (err, stdout, stderr) => {
          if (err) {
            logger.warn({ err, stderr }, "Bootstrap: apt-get install failed");
          } else {
            logger.info({ installed: missing }, "Bootstrap: apt-get install succeeded");
          }
          resolve();
        },
      );
    });
    return;
  }

  // nix-env: install each missing tool by attribute path, then bare name as fallback
  for (const tool of missing) {
    const attr = NIX_ATTRS[tool] ?? tool;
    const installed = await new Promise<boolean>((resolve) => {
      execFile(
        "nix-env",
        ["-iA", `nixpkgs.${attr}`],
        {
          env: { ...process.env, PATH: SYSTEM_PATH, HOME },
          timeout: 300_000,
        },
        (err, _stdout, stderr) => {
          if (err) {
            logger.warn({ tool, attr, stderr }, "Bootstrap: nix-env -iA failed, trying bare name");
            resolve(false);
          } else {
            resolve(true);
          }
        },
      );
    });

    if (!installed) {
      // Fallback: bare nix-env -i <tool>
      await new Promise<void>((resolve) => {
        execFile(
          "nix-env",
          ["-i", tool],
          {
            env: { ...process.env, PATH: SYSTEM_PATH, HOME },
            timeout: 300_000,
          },
          (err, _stdout, stderr) => {
            if (err) {
              logger.warn({ tool, stderr }, "Bootstrap: nix-env bare install also failed");
            } else {
              logger.info({ tool }, "Bootstrap: nix-env bare install succeeded");
            }
            resolve();
          },
        );
      });
    } else {
      logger.info({ tool }, `Bootstrap: nix-env installed ${tool}`);
    }
  }
}

// ── Start server ──────────────────────────────────────────────────────────────

const httpServer = createServer(app);
attachRealtime(httpServer);

httpServer.listen(port, (err?: Error) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }
  logger.info({ port }, "Server listening (HTTP + WebSocket)");

  // Run bootstrap after the server is accepting connections so startup
  // latency doesn't affect the first request.
  bootstrapEnvironment().catch((e: unknown) =>
    logger.error({ err: e }, "Bootstrap: unexpected error"),
  );
});
