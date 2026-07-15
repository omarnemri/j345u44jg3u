/**
 * Client-side radar/radio/track command handler.
 *
 * Commands are intercepted before reaching the socket so they run entirely
 * in-browser, writing directly to the xterm Terminal instance with animated
 * output. No server command log is produced for these (by design — they are
 * read-only queries against the public /api/flights endpoint).
 */
import type { Terminal as XTerminal } from "@xterm/xterm";

interface Flight {
  icao24: string;
  callsign: string;
  origin_country: string;
  longitude: number;
  latitude: number;
  altitude: number;
  velocity: number;
  heading: number;
  vertical_rate: number;
  squawk: string;
  origin_airport: string;
  dest_airport: string;
  airline: string;
  aircraft_type?: string;
}

const RADAR_VERBS = new Set(["radar", "radio", "track"]);

export function isRadarCommand(cmd: string): boolean {
  return RADAR_VERBS.has(cmd.trim().split(/\s+/)[0]?.toLowerCase() ?? "");
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function writeLines(
  term: XTerminal,
  lines: string[],
  msPerLine = 30,
): Promise<void> {
  for (const line of lines) {
    await delay(msPerLine);
    term.writeln(line);
  }
}

async function fetchFlights(): Promise<Flight[]> {
  const res = await fetch("/api/flights");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<Flight[]>;
}

async function fetchFlight(id: string): Promise<Flight | null> {
  const res = await fetch(`/api/flights/${encodeURIComponent(id)}`);
  if (!res.ok) return null;
  return res.json() as Promise<Flight>;
}

/** Red for declared emergencies, amber for radio failure, white for normal. */
function squawkLabel(squawk: string): string {
  if (squawk === "7700") return `\x1b[31m7700  EMERGENCY DECLARED\x1b[0m`;
  if (squawk === "7500") return `\x1b[31m7500  HIJACK ALERT\x1b[0m`;
  if (squawk === "7600") return `\x1b[33m7600  RADIO FAILURE\x1b[0m`;
  return squawk;
}

function compassPoint(h: number): string {
  const pts = ["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"];
  return pts[Math.round(h / 22.5) % 16]!;
}

function roughEta(): string {
  const h = 1 + Math.floor(Math.random() * 5);
  const m = Math.floor(Math.random() * 60);
  return `${h}h ${m.toString().padStart(2, "0")}m`;
}

// ── RADAR --SCAN ──────────────────────────────────────────────────────────────

async function cmdRadarScan(term: XTerminal): Promise<void> {
  const ts = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
  term.writeln(`\r\n\x1b[90m-- ADS-B SECTOR SWEEP  ${ts} --\x1b[0m`);

  let flights: Flight[] = [];
  let dataError = false;
  try {
    term.write("\x1b[90mFetching live contacts...\x1b[0m");
    flights = await fetchFlights();
    term.write("\r\x1b[K"); // clear the fetching line
  } catch {
    term.write("\r\x1b[K");
    term.writeln("\x1b[31m[ERROR] Upstream datalink unavailable\x1b[0m");
    dataError = true;
  }

  if (dataError) return;

  if (flights.length === 0) {
    term.writeln("\x1b[90mNo contacts returned. ADS-B upstream unreachable from this node.\x1b[0m");
    term.writeln("\x1b[90mThis environment does not have outbound access to OpenSky Network.\x1b[0m");
    return;
  }

  term.writeln(`\x1b[97m${flights.length} contact${flights.length !== 1 ? "s" : ""} acquired\x1b[0m`);
  term.writeln("");

  // Column header
  const COL = "\x1b[90m";
  const R   = "\x1b[0m";
  term.writeln(
    COL +
    "CALLSIGN     ICAO      LAT       LON        ALT ft   SPD kt   HDG    SQUAWK" +
    R,
  );
  term.writeln(
    COL +
    "--------     ----      ---       ---        ------   ------   ---    ------" +
    R,
  );

  for (const f of flights.slice(0, 25)) {
    const isAlert = ["7700", "7600", "7500"].includes(f.squawk);
    const sq = isAlert
      ? (f.squawk === "7600" ? `\x1b[33m${f.squawk}⚠\x1b[0m` : `\x1b[31m${f.squawk}⚠\x1b[0m`)
      : f.squawk;

    const row = [
      f.callsign.padEnd(12),
      f.icao24.toUpperCase().padEnd(9),
      f.latitude.toFixed(2).padStart(7) + "°",
      f.longitude.toFixed(2).padStart(9) + "°",
      String(f.altitude).padStart(9),
      String(f.velocity).padStart(8),
      (String(f.heading) + "°").padStart(6),
      "  " + sq,
    ].join(" ");

    term.writeln(row);
    await delay(18);
  }

  const alerts = flights.filter((f) => ["7700", "7600", "7500"].includes(f.squawk));
  if (alerts.length > 0) {
    term.writeln("");
    for (const a of alerts) {
      const color = a.squawk === "7600" ? "\x1b[33m" : "\x1b[31m";
      term.writeln(
        `${color}[ALERT] ${a.callsign.trim().padEnd(10)}  SQUAWK ${a.squawk}  ${a.latitude.toFixed(2)}° ${a.longitude.toFixed(2)}°\x1b[0m`,
      );
    }
  }
}

// ── RADIO --LISTEN ────────────────────────────────────────────────────────────

async function cmdRadioListen(term: XTerminal, target: string): Promise<void> {
  if (!target) {
    term.writeln("\x1b[31m[ERROR] Usage: radio --listen <callsign|icao24>\x1b[0m");
    return;
  }

  const ts = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
  term.writeln(`\r\n\x1b[90m-- TRANSPONDER ACQUISITION  ${ts} --\x1b[0m`);
  term.writeln(`Target: ${target.toUpperCase()}`);

  term.write("\x1b[90mMode-S interrogation...\x1b[0m");
  await delay(600);
  term.write("\r\x1b[K");

  const flight = await fetchFlight(target);

  if (!flight) {
    term.writeln(
      `\x1b[31m[LOCK FAILED] No transponder response from ${target.toUpperCase()}\x1b[0m`,
    );
    term.writeln("\x1b[90mRun 'radar --scan' to list active contacts.\x1b[0m");
    return;
  }

  term.writeln(`\x1b[32mDatalink established: ${flight.callsign.trim()}\x1b[0m`);
  term.writeln("");

  await writeLines(
    term,
    [
      `  CALLSIGN    ${flight.callsign.trim()}`,
      `  ICAO24      ${flight.icao24.toUpperCase()}`,
      `  AIRLINE     ${flight.airline}`,
      `  AIRCRAFT    ${flight.aircraft_type ?? "Unknown"}`,
      `  ORIGIN      ${flight.origin_airport}`,
      `  DESTINATION ${flight.dest_airport}`,
      `  COUNTRY     ${flight.origin_country}`,
      "",
      `  POSITION    ${flight.latitude.toFixed(4)}°N  ${flight.longitude.toFixed(4)}°W`,
      `  ALTITUDE    ${flight.altitude.toLocaleString()} ft`,
      `  SPEED       ${flight.velocity} kts  (${Math.round(flight.velocity * 1.852)} km/h)`,
      `  HEADING     ${flight.heading}°  ${compassPoint(flight.heading)}`,
      `  VERT RATE   ${flight.vertical_rate >= 0 ? "+" : ""}${flight.vertical_rate} fpm`,
      `  SQUAWK      ${squawkLabel(flight.squawk)}`,
      "",
      `  ETA (est.)  ~${roughEta()}`,
      `  TIMESTAMP   ${new Date().toISOString()}`,
    ],
    28,
  );
}

// ── TRACK --FLIGHT ────────────────────────────────────────────────────────────

async function cmdTrackFlight(term: XTerminal, target: string): Promise<void> {
  if (!target) {
    term.writeln("\x1b[31m[ERROR] Usage: track --flight <callsign|icao24>\x1b[0m");
    return;
  }

  const ts = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
  term.writeln(`\r\n\x1b[90m-- RADAR LOCK SEQUENCE  ${ts} --\x1b[0m`);
  term.writeln(`Target: ${target.toUpperCase()}`);

  term.write("\x1b[90mAcquiring track lock...\x1b[0m");
  await delay(700);
  term.write("\r\x1b[K");

  const flight = await fetchFlight(target);

  if (!flight) {
    term.writeln(
      `\x1b[31m[TRACK FAILED] Cannot acquire ${target.toUpperCase()}\x1b[0m`,
    );
    term.writeln("\x1b[90mRun 'radar --scan' to list active contacts.\x1b[0m");
    return;
  }

  term.writeln(`\x1b[32mTrack lock confirmed: ${flight.callsign.trim()}\x1b[0m`);
  term.writeln("\x1b[90mTelemetry stream active\x1b[0m");
  term.writeln("");

  // 4 telemetry ticks
  for (let tick = 0; tick < 4; tick++) {
    const latD  = (Math.random() - 0.5) * 0.002;
    const lonD  = (Math.random() - 0.5) * 0.004;
    const altD  = Math.round((Math.random() - 0.5) * 80);
    const spdD  = Math.round((Math.random() - 0.5) * 6);
    const stamp = new Date().toISOString();

    await writeLines(
      term,
      [
        `\x1b[90m[T+${tick}s]\x1b[0m`,
        `  LAT    ${(flight.latitude  + latD * (tick + 1)).toFixed(5)}°N`,
        `  LON    ${(flight.longitude + lonD * (tick + 1)).toFixed(5)}°W`,
        `  ALT    ${(flight.altitude  + altD).toLocaleString()} ft`,
        `  SPD    ${flight.velocity + spdD} kts`,
        `  HDG    ${flight.heading}°  |  VRATE: ${flight.vertical_rate >= 0 ? "+" : ""}${flight.vertical_rate} fpm`,
        `  STAMP  \x1b[90m${stamp}\x1b[0m`,
        "",
      ],
      22,
    );

    if (tick < 3) await delay(600);
  }

  term.writeln(`  SQUAWK ${squawkLabel(flight.squawk)}`);
  term.writeln(`  ETA    ~${roughEta()}`);
  term.writeln("\x1b[90mTelemetry stream closed.\x1b[0m");
}

// ── Dispatcher ────────────────────────────────────────────────────────────────

export async function handleRadarCommand(
  term: XTerminal,
  cmd: string,
): Promise<void> {
  const parts = cmd.trim().split(/\s+/);
  const verb  = parts[0]?.toLowerCase() ?? "";
  const flag  = parts[1]?.toLowerCase() ?? "";
  const arg   = parts.slice(2).join(" ").trim();

  if (verb === "radar") {
    if (flag === "--scan") {
      await cmdRadarScan(term);
    } else {
      term.writeln("\r\nradar --scan               Sweep all airspace sectors");
      term.writeln("radio --listen <callsign>  Lock onto a flight transponder");
      term.writeln("track --flight <callsign>  Live telemetry stream");
    }
    return;
  }

  if (verb === "radio") {
    if (flag === "--listen") {
      await cmdRadioListen(term, arg);
    } else {
      term.writeln("\x1b[31m[ERROR] Usage: radio --listen <callsign|icao24>\x1b[0m");
    }
    return;
  }

  if (verb === "track") {
    if (flag === "--flight") {
      await cmdTrackFlight(term, arg);
    } else {
      term.writeln("\x1b[31m[ERROR] Usage: track --flight <callsign|icao24>\x1b[0m");
    }
    return;
  }

  term.writeln(`\x1b[31m[ERROR] Unknown radar command: ${cmd}\x1b[0m`);
}
