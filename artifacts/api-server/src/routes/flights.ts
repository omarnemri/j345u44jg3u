import { Router, type IRouter } from "express";
import { logger } from "../lib/logger";

const router: IRouter = Router();

export interface Flight {
  icao24: string;
  callsign: string;
  origin_country: string;
  longitude: number;
  latitude: number;
  altitude: number;      // feet
  on_ground: boolean;
  velocity: number;      // knots
  heading: number;       // degrees true
  vertical_rate: number; // ft/min
  squawk: string;
  origin_airport: string;
  dest_airport: string;
  airline: string;
  aircraft_type: string;
}

// ── OpenSky cache ─────────────────────────────────────────────────────────────

let cachedFlights: Flight[] = [];
let cacheTimestamp = 0;
const CACHE_TTL_MS = 15_000; // 15-second server-side cache

// ── Source: OpenSky Network ───────────────────────────────────────────────────

async function fetchFromOpenSky(): Promise<Flight[]> {
  // Broad North Atlantic + Continental bounding box
  const url =
    "https://opensky-network.org/api/states/all?lamin=20&lamax=72&lomin=-130&lomax=40";
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`OpenSky HTTP ${res.status}`);

  const data = (await res.json()) as { states?: unknown[][] };
  if (!Array.isArray(data.states) || data.states.length === 0) return [];

  const flights: Flight[] = [];
  for (const s of data.states.slice(0, 100)) {
    if (!Array.isArray(s)) continue;
    const icao24   = String(s[0] ?? "").trim();
    const callsign = String(s[1] ?? "").trim();
    const lon      = typeof s[5] === "number" ? s[5] : null;
    const lat      = typeof s[6] === "number" ? s[6] : null;
    const baroAlt  = typeof s[7] === "number" ? s[7] : null; // metres
    const onGround = Boolean(s[8]);
    const velocity = typeof s[9] === "number" ? s[9] : 0;   // m/s
    const heading  = typeof s[10] === "number" ? s[10] : 0;
    const vRate    = typeof s[11] === "number" ? s[11] : 0;  // m/s
    const squawk   = String(s[14] ?? "1200").trim() || "1200";

    if (!lon || !lat || !callsign || onGround) continue;

    flights.push({
      icao24,
      callsign,
      origin_country: String(s[2] ?? "Unknown"),
      longitude: lon,
      latitude: lat,
      altitude: baroAlt ? Math.round(baroAlt * 3.28084) : 0,
      on_ground: false,
      velocity: Math.round(velocity * 1.94384),      // m/s → knots
      heading: Math.round(heading),
      vertical_rate: Math.round(vRate * 196.850394), // m/s → ft/min
      squawk,
      origin_airport: "UNKN",
      dest_airport:   "UNKN",
      airline:        "Unknown",
      aircraft_type:  "Unknown",
    });
  }
  return flights;
}

// ── Source: airplanes.live (community ADS-B, no auth required) ───────────────
// Covers a ~3000nm radius centred on the North Atlantic (40°N, -30°W).

interface AirplanesLiveAc {
  hex?: string;
  flight?: string;
  lat?: number;
  lon?: number;
  alt_baro?: number | "ground";
  gs?: number;       // knots
  track?: number;
  baro_rate?: number; // ft/min
  squawk?: string;
  r?: string;        // registration
  t?: string;        // aircraft type
}

async function fetchFromAirplanesLive(): Promise<Flight[]> {
  // lat=40, lon=-30, radius=3000nm — covers CONUS + North Atlantic + Europe
  const url = "https://api.airplanes.live/v2/point/40/-30/3000";
  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`airplanes.live HTTP ${res.status}`);

  const data = (await res.json()) as { ac?: AirplanesLiveAc[] };
  if (!Array.isArray(data.ac) || data.ac.length === 0) return [];

  const flights: Flight[] = [];
  for (const a of data.ac.slice(0, 100)) {
    const icao24   = (a.hex ?? "").trim().toLowerCase();
    const callsign = (a.flight ?? "").trim();
    const lon      = a.lon ?? null;
    const lat      = a.lat ?? null;
    const altBaro  = typeof a.alt_baro === "number" ? a.alt_baro : null;
    const velocity = a.gs ?? 0;      // already knots
    const heading  = a.track ?? 0;
    const vRate    = a.baro_rate ?? 0;
    const squawk   = (a.squawk ?? "1200").trim() || "1200";

    if (!lon || !lat || !callsign || altBaro === null || altBaro <= 0) continue;

    flights.push({
      icao24,
      callsign,
      origin_country: "Unknown",
      longitude: lon,
      latitude: lat,
      altitude: Math.round(altBaro),   // already feet
      on_ground: false,
      velocity: Math.round(velocity),
      heading: Math.round(heading),
      vertical_rate: Math.round(vRate),
      squawk,
      origin_airport: "UNKN",
      dest_airport:   "UNKN",
      airline:        "Unknown",
      aircraft_type:  a.t ?? "Unknown",
    });
  }
  return flights;
}

// ── Fetch from whichever source is alive ──────────────────────────────────────

async function fetchLive(): Promise<Flight[]> {
  // Try OpenSky first; fall through to airplanes.live on any failure.
  try {
    const flights = await fetchFromOpenSky();
    if (flights.length > 0) {
      logger.info({ count: flights.length, source: "opensky" }, "Flights refreshed");
      return flights;
    }
    logger.warn("OpenSky returned 0 flights — trying airplanes.live");
  } catch (err) {
    logger.warn({ err }, "OpenSky unavailable — trying airplanes.live");
  }

  const flights = await fetchFromAirplanesLive(); // throws on hard failure
  logger.info({ count: flights.length, source: "airplanes.live" }, "Flights refreshed");
  return flights;
}

async function getFlights(): Promise<Flight[]> {
  const now = Date.now();
  if (cachedFlights.length > 0 && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedFlights;
  }
  try {
    cachedFlights = await fetchLive();
    cacheTimestamp = now;
  } catch (err) {
    logger.warn({ err }, "All live sources unavailable");
    if (cachedFlights.length === 0) throw err; // no stale cache either
    logger.info({ count: cachedFlights.length }, "Serving stale cache");
  }
  return cachedFlights;
}

// ── Routes ────────────────────────────────────────────────────────────────────

router.get("/flights", async (_req, res): Promise<void> => {
  try {
    const flights = await getFlights();
    res.json(flights);
  } catch (err) {
    logger.error({ err }, "All live sources unavailable and no cache");
    res.set("X-Flight-Status", "unavailable");
    res.json([]);
  }
});

router.get("/flights/:id", async (req, res): Promise<void> => {
  try {
    const flights = await getFlights();
    const id = req.params.id.toLowerCase().replace(/\s/g, "");
    const flight = flights.find(
      (f) =>
        f.icao24.toLowerCase() === id ||
        f.callsign.toLowerCase().replace(/\s/g, "") === id,
    );
    if (!flight) {
      res.status(404).json({ error: `Flight not found: ${req.params.id}` });
      return;
    }
    res.json(flight);
  } catch (err) {
    logger.error({ err }, "Error serving GET /flights/:id");
    res.status(503).json({ error: "Live flight data unavailable" });
  }
});

export default router;
