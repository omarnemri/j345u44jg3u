import { Router, type IRouter } from "express";
import { requireAuth } from "../middlewares/requireAuth";
import { logger } from "../lib/logger";

const router: IRouter = Router();
router.use(requireAuth);

// ── Local rule-based command resolver ────────────────────────────────────────
// No external API calls. Each rule is checked in order; first match wins.

interface Rule {
  pattern: RegExp;
  command: string;
}

const RULES: Rule[] = [
  // nmap / scan — rootless Python port scanner
  {
    pattern: /\bnmap\b|\bscan\b/i,
    command:
      "cat << 'EOF' > scanner.py\nimport socket\ntarget = 'localhost'\nports = [21, 22, 80, 443, 3000, 5000, 8080]\nprint(f'Scanning {target}...')\nfor p in ports:\n    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)\n    s.settimeout(0.3)\n    if s.connect_ex((target, p)) == 0:\n        print(f'Port {p}: OPEN')\n    s.close()\nEOF\npython3 scanner.py",
  },
  // Wi-Fi / wireless passwords — not available in cloud container
  {
    pattern: /\bwifi\b|\bwireless\b|\bpassword\b/i,
    command: "echo 'Wireless interfaces are not available in this cloud container.'",
  },
  // Network reconnaissance
  {
    pattern: /\bscan\b.*\bport|\bport\b.*\bscan/i,
    command: "nmap -sV --open 127.0.0.1",
  },
  // Who am I / privilege check
  {
    pattern: /\bwhoami\b|\bprivilege|current\s+user/i,
    command: "whoami && id",
  },
  // Directory listing / files
  {
    pattern: /\blist\s+files|\bls\b|\bdirectory/i,
    command: "ls -la",
  },
  // Network interfaces
  {
    pattern: /\binterface|\bip\s+addr|\bnetwork\s+info/i,
    command: "ip addr show",
  },
  // Open connections / listening ports
  {
    pattern: /\bopen\s+port|\blistening|\bnetstat|active\s+connect/i,
    command: "ss -tlnp",
  },
  // DNS lookup
  {
    pattern: /\bdns\b|\bdig\b|\bnslookup/i,
    command: "dig +short google.com",
  },
  // Ping / reachability
  {
    pattern: /\bping\b|\breach|\bconnectivity/i,
    command: "ping -c 4 127.0.0.1",
  },
  // OS / system info
  {
    pattern: /\bos\b|\bsystem\s+info|\buname|\bkernel/i,
    command: "uname -a",
  },
  // Running processes
  {
    pattern: /\bprocess|\brunning\s+service|\bps\b/i,
    command: "ps aux --no-header | head -20",
  },
  // Disk usage
  {
    pattern: /\bdisk|\bstorage|\bdf\b/i,
    command: "df -h",
  },
  // ARP / host discovery
  {
    pattern: /\barp\b|\bhost\s+discovery|\bneighbor/i,
    command: "arp -a",
  },
];

const FALLBACK_DONE =
  "DONE: Task not recognised — no matching command rule found. Please describe the cybersecurity action more specifically (e.g. 'scan ports', 'install nmap', 'check wifi').";

function resolveCommand(prompt: string): string {
  for (const rule of RULES) {
    if (rule.pattern.test(prompt)) return rule.command;
  }
  return FALLBACK_DONE;
}

// ── In-memory session store ──────────────────────────────────────────────────
interface Turn {
  role: "user" | "assistant";
  content: string;
}

interface AiSession {
  turns: Turn[];
  commandCount: number;
  createdAt: number; // epoch ms — refreshed on each turn
}

const sessions = new Map<string, AiSession>();
const SESSION_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_COMMANDS = 12;

setInterval(() => {
  const now = Date.now();
  for (const [id, session] of sessions) {
    if (now - session.createdAt > SESSION_TTL_MS) sessions.delete(id);
  }
}, 60_000);

// ── POST /ai/task — start a new AI session ───────────────────────────────────
router.post("/ai/task", async (req, res): Promise<void> => {
  const user = req.appUser!;
  if (user.status !== "approved" || !user.contractAccepted) {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  const task = typeof req.body?.task === "string" ? req.body.task.trim() : "";

  if (!task) {
    res.status(400).json({ error: "task is required" });
    return;
  }
  if (task.length > 1000) {
    res.status(400).json({ error: "task too long (max 1000 chars)" });
    return;
  }

  const response = resolveCommand(task);

  const sessionId = crypto.randomUUID();
  sessions.set(sessionId, {
    turns: [
      { role: "user", content: task },
      { role: "assistant", content: response },
    ],
    commandCount: response.toUpperCase().startsWith("DONE:") ? 0 : 1,
    createdAt: Date.now(),
  });

  logger.info({ userId: user.id, task: task.slice(0, 80), response }, "AI task started");

  if (response.toUpperCase().startsWith("DONE:")) {
    sessions.delete(sessionId);
    res.json({ sessionId, done: true, summary: response.slice(5).trim() });
  } else {
    res.json({ sessionId, done: false, command: response });
  }
});

// ── POST /ai/next — continue session after command output ────────────────────
router.post("/ai/next", async (req, res): Promise<void> => {
  const user = req.appUser!;
  if (user.status !== "approved" || !user.contractAccepted) {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  const sessionId =
    typeof req.body?.sessionId === "string" ? req.body.sessionId : "";
  const output = typeof req.body?.output === "string" ? req.body.output : "";

  if (!sessionId) {
    res.status(400).json({ error: "sessionId is required" });
    return;
  }

  const session = sessions.get(sessionId);
  if (!session) {
    res.status(404).json({ error: "Session not found or expired" });
    return;
  }

  // Cap at MAX_COMMANDS to mirror the original safety rule
  if (session.commandCount >= MAX_COMMANDS) {
    sessions.delete(sessionId);
    res.json({
      done: true,
      summary: `Reached maximum command limit (${MAX_COMMANDS}). Review the output above for findings.`,
    });
    return;
  }

  // After the first command runs, the session is considered complete for the
  // rule-based engine (one matching command per task). Return DONE with the
  // captured output as a summary.
  const summary = output.trim()
    ? `Command executed. Output: ${output.slice(0, 300).trim()}`
    : "Command executed successfully.";

  sessions.delete(sessionId);

  logger.info({ userId: user.id, sessionId }, "AI session completed");

  res.json({ done: true, summary });
});

export default router;
