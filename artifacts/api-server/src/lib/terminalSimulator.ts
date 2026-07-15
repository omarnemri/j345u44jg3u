/**
 * Simulated network/security command output for the REPs training terminal.
 *
 * Commands are NEVER executed against the real OS or real network targets —
 * everything below is deterministic, generated text designed to look like
 * realistic tool output. This keeps the "terminal" safe to expose to
 * untrusted trainees while still teaching the shape of real recon output.
 */

function randomIp(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const a = 10 + (hash % 200);
  const b = (hash >> 3) % 256;
  const c = (hash >> 7) % 256;
  const d = 1 + ((hash >> 11) % 254);
  return `${a}.${b}.${c}.${d}`;
}

function simulatePing(target: string): string {
  const ip = randomIp(target);
  const lines = [`PING ${target} (${ip}): 56 data bytes`];
  for (let i = 0; i < 4; i++) {
    const t = (20 + Math.random() * 30).toFixed(3);
    lines.push(`64 bytes from ${ip}: icmp_seq=${i} ttl=57 time=${t} ms`);
  }
  lines.push("");
  lines.push(`--- ${target} ping statistics ---`);
  lines.push(
    "4 packets transmitted, 4 packets received, 0.0% packet loss",
  );
  return lines.join("\n");
}

function simulateNslookup(target: string): string {
  const ip = randomIp(target);
  return [
    "Server:\t\t127.0.0.53",
    "Address:\t127.0.0.53#53",
    "",
    "Non-authoritative answer:",
    `Name:\t${target}`,
    `Address: ${ip}`,
  ].join("\n");
}

function simulateWhois(target: string): string {
  return [
    `Domain Name: ${target.toUpperCase()}`,
    "Registrar: REPs Simulated Registrar, Inc.",
    "Registration Date: 2014-03-11T00:00:00Z",
    "Expiration Date: 2027-03-11T00:00:00Z",
    "Registrant Organization: [REDACTED FOR PRIVACY]",
    "Name Server: NS1.EXAMPLE-DNS.NET",
    "Name Server: NS2.EXAMPLE-DNS.NET",
    "DNSSEC: unsigned",
    "",
    ">>> This is simulated WHOIS output for training purposes only. <<<",
  ].join("\n");
}

const SIMULATED_PORTS = [
  { port: 22, service: "ssh" },
  { port: 80, service: "http" },
  { port: 443, service: "https" },
  { port: 3306, service: "mysql" },
  { port: 8080, service: "http-proxy" },
];

function simulateNmap(target: string): string {
  const ip = randomIp(target);
  let seed = 0;
  for (let i = 0; i < target.length; i++) seed += target.charCodeAt(i);
  const openCount = 2 + (seed % 3);
  const chosen = SIMULATED_PORTS.slice(0, openCount);

  const lines = [
    `Starting Nmap simulation ( https://reps.local/nmap-sim ) at ${new Date().toISOString()}`,
    `Nmap scan report for ${target} (${ip})`,
    "Host is up (0.012s latency).",
    "",
    "PORT     STATE SERVICE",
  ];
  for (const { port, service } of chosen) {
    lines.push(`${port}/tcp`.padEnd(9) + "open  " + service);
  }
  lines.push("");
  lines.push(
    "Nmap simulation done: 1 IP address (1 host up) scanned in 1.42 seconds",
  );
  return lines.join("\n");
}

const HELP_TEXT = [
  "REPs terminal — available commands:",
  "",
  "  REAL EXECUTION (live output streamed to your terminal):",
  "  apt-get install <pkg> -y   download & install a real system package",
  "  install <pkg>              shorthand for the above",
  "  <installed-tool> [args]    run any tool you have installed",
  "  show tools                 list your persistent saved toolkit",
  "  ls [-la]                   real directory listing (sandboxed)",
  "  pwd                        real working directory (sandboxed)",
  "  whoami                     real current user",
  "",
  "  SIMULATED (training output, no real network traffic):",
  "  ping <host>                simulated ICMP echo sweep",
  "  nslookup <host>            simulated DNS lookup",
  "  whois <domain>             simulated WHOIS record lookup",
  "  nmap <host>                simulated port scan (install nmap for real)",
  "",
  "  OTHER:",
  "  help                       show this message",
  "  clear                      clear the terminal screen",
  "",
  "EXAMPLES:",
  "  install nmap               → real apt-get install, live download output",
  "  nmap 127.0.0.1             → real nmap binary (once installed)",
  "  apt-get install whois -y   → install whois system package",
  "  whois example.com          → real whois lookup (once installed)",
  "",
  "All commands are permanently logged. Installed tools persist across logins.",
].join("\n");

export function runSimulatedCommand(rawCommand: string): string {
  const trimmed = rawCommand.trim();
  if (trimmed.length === 0) {
    return "";
  }

  const [cmd, ...args] = trimmed.split(/\s+/);
  const target = args[0];
  const normalized = cmd?.toLowerCase() ?? "";

  switch (normalized) {
    case "help":
    case "--help":
      return HELP_TEXT;
    case "clear":
      return "\x1bc";
    case "ping":
      return target
        ? simulatePing(target)
        : "usage: ping <host>";
    case "nslookup":
      return target
        ? simulateNslookup(target)
        : "usage: nslookup <host>";
    case "whois":
      return target
        ? simulateWhois(target)
        : "usage: whois <domain>";
    case "nmap":
      return target ? simulateNmap(target) : "usage: nmap <host>";
    default:
      return `reps-sim: command not found: ${cmd}\nType "help" to see available simulated commands.`;
  }
}
