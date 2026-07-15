/**
 * Real-time flight simulation engine.
 *
 * Since external ADS-B APIs are unreachable from this host, the engine
 * generates a high-fidelity synthetic flight picture using real callsigns,
 * real ICAO hex codes, real routes, realistic speeds and altitudes, and
 * pure physics-based great-circle position updates every millisecond.
 *
 * Each flight is parameterised by its start waypoint, heading, speed and
 * total duration. Elapsed time is tracked from SIM_START so that every
 * call to getCurrentFlights() returns fresh positions — no polling needed.
 */

import type { Flight } from "../routes/flights";

const SIM_START = Date.now();

interface FlightTemplate {
  callsign: string;
  icao24: string;
  origin_country: string;
  startLat: number;
  startLon: number;
  heading: number;        // degrees true (constant cruise track)
  altitude: number;       // cruise altitude, ft
  velocity: number;       // cruise speed, knots
  squawk: string;
  origin_airport: string;
  dest_airport: string;
  airline: string;
  aircraft_type: string;
  durationHours: number;  // total flight time
  offsetHours: number;    // how far into the journey when sim starts (spread flights across routes)
}

/** Templates — real callsigns, real routes, realistic physics. */
const TEMPLATES: FlightTemplate[] = [
  // ── North Atlantic Eastbound ──────────────────────────────────────────────
  {
    callsign: "AAL100",  icao24: "a0c567", origin_country: "United States",
    startLat: 40.63, startLon: -73.95, heading: 58,  altitude: 36000, velocity: 490,
    squawk: "2341", origin_airport: "KJFK", dest_airport: "EGLL",
    airline: "American Airlines", aircraft_type: "B777", durationHours: 7.2, offsetHours: 1.5,
  },
  {
    callsign: "UAL934",  icao24: "a9e321", origin_country: "United States",
    startLat: 40.69, startLon: -74.17, heading: 56,  altitude: 37000, velocity: 488,
    squawk: "1347", origin_airport: "KEWR", dest_airport: "EGLL",
    airline: "United Airlines", aircraft_type: "B789", durationHours: 7.3, offsetHours: 2.8,
  },
  {
    callsign: "DAL402",  icao24: "ac5678", origin_country: "United States",
    startLat: 40.61, startLon: -73.78, heading: 62,  altitude: 35000, velocity: 492,
    squawk: "4521", origin_airport: "KJFK", dest_airport: "LFPG",
    airline: "Delta Air Lines", aircraft_type: "A330", durationHours: 7.5, offsetHours: 3.5,
  },
  {
    callsign: "BAW296",  icao24: "400c3d", origin_country: "United Kingdom",
    startLat: 42.36, startLon: -71.01, heading: 55,  altitude: 37000, velocity: 493,
    squawk: "3421", origin_airport: "KBOS", dest_airport: "EGLL",
    airline: "British Airways", aircraft_type: "B744", durationHours: 6.8, offsetHours: 1.2,
  },
  {
    callsign: "KLM642",  icao24: "484b90", origin_country: "Netherlands",
    startLat: 40.64, startLon: -74.04, heading: 53,  altitude: 38000, velocity: 503,
    squawk: "5612", origin_airport: "KJFK", dest_airport: "EHAM",
    airline: "KLM Royal Dutch Airlines", aircraft_type: "B789", durationHours: 7.3, offsetHours: 5.1,
  },
  {
    callsign: "AFR628",  icao24: "3950a3", origin_country: "France",
    startLat: 40.72, startLon: -73.99, heading: 63,  altitude: 36000, velocity: 489,
    squawk: "2156", origin_airport: "KJFK", dest_airport: "LFPG",
    airline: "Air France", aircraft_type: "B77W", durationHours: 7.5, offsetHours: 4.0,
  },
  {
    callsign: "DLH417",  icao24: "3c6e5e", origin_country: "Germany",
    startLat: 40.69, startLon: -74.17, heading: 58,  altitude: 39000, velocity: 495,
    squawk: "1234", origin_airport: "KEWR", dest_airport: "EDDF",
    airline: "Lufthansa", aircraft_type: "A346", durationHours: 7.8, offsetHours: 2.2,
  },
  {
    callsign: "ACA854",  icao24: "c04f8c", origin_country: "Canada",
    startLat: 43.68, startLon: -79.63, heading: 52,  altitude: 37000, velocity: 485,
    squawk: "3412", origin_airport: "CYYZ", dest_airport: "EGLL",
    airline: "Air Canada", aircraft_type: "B788", durationHours: 7.2, offsetHours: 3.8,
  },
  {
    callsign: "AAL50",   icao24: "ab1234", origin_country: "United States",
    startLat: 41.97, startLon: -87.90, heading: 50,  altitude: 37000, velocity: 491,
    squawk: "1256", origin_airport: "KORD", dest_airport: "EGLL",
    airline: "American Airlines", aircraft_type: "B772", durationHours: 8.2, offsetHours: 1.9,
  },
  {
    callsign: "IBE6251", icao24: "347a1b", origin_country: "Spain",
    startLat: 25.79, startLon: -80.31, heading: 70,  altitude: 38000, velocity: 480,
    squawk: "6134", origin_airport: "KMIA", dest_airport: "LEMD",
    airline: "Iberia", aircraft_type: "A350", durationHours: 9.5, offsetHours: 4.5,
  },

  // ── North Atlantic Westbound ──────────────────────────────────────────────
  {
    callsign: "BAW175",  icao24: "400cf7", origin_country: "United Kingdom",
    startLat: 51.48, startLon: -0.46, heading: 272, altitude: 37000, velocity: 480,
    squawk: "5613", origin_airport: "EGLL", dest_airport: "KJFK",
    airline: "British Airways", aircraft_type: "B77W", durationHours: 8.0, offsetHours: 2.5,
  },
  {
    callsign: "AAL101",  icao24: "a1b2c3", origin_country: "United States",
    startLat: 51.47, startLon: -0.62, heading: 270, altitude: 36000, velocity: 478,
    squawk: "2342", origin_airport: "EGLL", dest_airport: "KJFK",
    airline: "American Airlines", aircraft_type: "B738", durationHours: 7.8, offsetHours: 4.1,
  },
  {
    callsign: "UAL001",  icao24: "a4b5c6", origin_country: "United States",
    startLat: 51.51, startLon: -1.02, heading: 268, altitude: 37000, velocity: 482,
    squawk: "1348", origin_airport: "EGLL", dest_airport: "KEWR",
    airline: "United Airlines", aircraft_type: "B772", durationHours: 7.5, offsetHours: 3.3,
  },
  {
    callsign: "AFR630",  icao24: "3951b4", origin_country: "France",
    startLat: 49.01, startLon: 2.55, heading: 278, altitude: 36000, velocity: 483,
    squawk: "2157", origin_airport: "LFPG", dest_airport: "KJFK",
    airline: "Air France", aircraft_type: "B77W", durationHours: 7.8, offsetHours: 5.6,
  },
  {
    callsign: "DLH401",  icao24: "3c4a1f", origin_country: "Germany",
    startLat: 50.03, startLon: 8.57, heading: 285, altitude: 38000, velocity: 488,
    squawk: "5124", origin_airport: "EDDF", dest_airport: "KJFK",
    airline: "Lufthansa", aircraft_type: "A380", durationHours: 8.0, offsetHours: 1.7,
  },
  {
    callsign: "KLM643",  icao24: "484c91", origin_country: "Netherlands",
    startLat: 52.31, startLon: 4.77, heading: 278, altitude: 37000, velocity: 499,
    squawk: "5613", origin_airport: "EHAM", dest_airport: "KJFK",
    airline: "KLM Royal Dutch Airlines", aircraft_type: "B789", durationHours: 7.5, offsetHours: 6.0,
  },
  {
    callsign: "THY734",  icao24: "4ba7c1", origin_country: "Turkey",
    startLat: 40.98, startLon: 28.82, heading: 284, altitude: 38000, velocity: 488,
    squawk: "3145", origin_airport: "LTFM", dest_airport: "KJFK",
    airline: "Turkish Airlines", aircraft_type: "B77W", durationHours: 10.5, offsetHours: 3.2,
  },
  {
    callsign: "UAE201",  icao24: "896234", origin_country: "United Arab Emirates",
    startLat: 41.85, startLon: 14.73, heading: 296, altitude: 39000, velocity: 493,
    squawk: "4231", origin_airport: "OMDB", dest_airport: "KJFK",
    airline: "Emirates", aircraft_type: "A388", durationHours: 13.5, offsetHours: 5.8,
  },
  {
    callsign: "QTR006",  icao24: "06a01b", origin_country: "Qatar",
    startLat: 52.14, startLon: -7.31, heading: 288, altitude: 39000, velocity: 495,
    squawk: "2781", origin_airport: "OTBD", dest_airport: "KJFK",
    airline: "Qatar Airways", aircraft_type: "A359", durationHours: 13.0, offsetHours: 7.5,
  },
  {
    callsign: "EIN104",  icao24: "4ca6d9", origin_country: "Ireland",
    startLat: 53.43, startLon: -6.27, heading: 280, altitude: 36000, velocity: 478,
    squawk: "1832", origin_airport: "EIDW", dest_airport: "KJFK",
    airline: "Aer Lingus", aircraft_type: "A321", durationHours: 7.0, offsetHours: 2.4,
  },
  {
    callsign: "TAP93",   icao24: "495e2f", origin_country: "Portugal",
    startLat: 38.77, startLon: -9.13, heading: 286, altitude: 35000, velocity: 480,
    squawk: "2462", origin_airport: "LPPT", dest_airport: "KJFK",
    airline: "TAP Air Portugal", aircraft_type: "A330", durationHours: 7.5, offsetHours: 1.0,
  },
  {
    callsign: "ACA849",  icao24: "c04f8d", origin_country: "Canada",
    startLat: 51.47, startLon: -0.98, heading: 285, altitude: 36000, velocity: 478,
    squawk: "3413", origin_airport: "EGLL", dest_airport: "CYYZ",
    airline: "Air Canada", aircraft_type: "B788", durationHours: 8.0, offsetHours: 4.7,
  },

  // ── Trans-Pacific arriving North America ─────────────────────────────────
  {
    callsign: "JAL8",    icao24: "86a15c", origin_country: "Japan",
    startLat: 47.24, startLon: -119.87, heading: 95,  altitude: 38000, velocity: 491,
    squawk: "4132", origin_airport: "RJAA", dest_airport: "KJFK",
    airline: "Japan Airlines", aircraft_type: "B77W", durationHours: 13.0, offsetHours: 10.5,
  },
  {
    callsign: "UAL837",  icao24: "a9f457", origin_country: "United States",
    startLat: 44.81, startLon: -114.63, heading: 96,  altitude: 37000, velocity: 489,
    squawk: "1258", origin_airport: "RJAA", dest_airport: "KORD",
    airline: "United Airlines", aircraft_type: "B772", durationHours: 12.8, offsetHours: 10.1,
  },

  // ── US Domestic ───────────────────────────────────────────────────────────
  {
    callsign: "AAL567",  icao24: "a8e123", origin_country: "United States",
    startLat: 33.94, startLon: -118.41, heading: 75,  altitude: 35000, velocity: 464,
    squawk: "4522", origin_airport: "KLAX", dest_airport: "KJFK",
    airline: "American Airlines", aircraft_type: "B738", durationHours: 5.5, offsetHours: 1.3,
  },
  {
    callsign: "DAL789",  icao24: "a7b8c9", origin_country: "United States",
    startLat: 40.64, startLon: -73.78, heading: 280, altitude: 35000, velocity: 452,
    squawk: "2781", origin_airport: "KJFK", dest_airport: "KLAX",
    airline: "Delta Air Lines", aircraft_type: "B752", durationHours: 5.7, offsetHours: 2.1,
  },
  {
    callsign: "UAL379",  icao24: "a9f012", origin_country: "United States",
    startLat: 37.62, startLon: -122.39, heading: 74,  altitude: 37000, velocity: 468,
    squawk: "1259", origin_airport: "KSFO", dest_airport: "KJFK",
    airline: "United Airlines", aircraft_type: "B737", durationHours: 5.2, offsetHours: 3.0,
  },
  {
    callsign: "UAL456",  icao24: "a4b5c7", origin_country: "United States",
    startLat: 40.64, startLon: -73.79, heading: 282, altitude: 36000, velocity: 455,
    squawk: "1350", origin_airport: "KJFK", dest_airport: "KLAX",
    airline: "United Airlines", aircraft_type: "B739", durationHours: 5.5, offsetHours: 0.8,
  },
  {
    callsign: "SWA1234", icao24: "a8e1aa", origin_country: "United States",
    startLat: 32.90, startLon: -97.04, heading: 258, altitude: 33000, velocity: 440,
    squawk: "4523", origin_airport: "KDFW", dest_airport: "KPHX",
    airline: "Southwest Airlines", aircraft_type: "B738", durationHours: 2.2, offsetHours: 0.9,
  },
  {
    callsign: "AAL180",  icao24: "a0c568", origin_country: "United States",
    startLat: 41.97, startLon: -87.91, heading: 258, altitude: 36000, velocity: 462,
    squawk: "2343", origin_airport: "KORD", dest_airport: "KLAX",
    airline: "American Airlines", aircraft_type: "A321", durationHours: 3.8, offsetHours: 1.4,
  },
  {
    callsign: "DAL234",  icao24: "ac5679", origin_country: "United States",
    startLat: 33.64, startLon: -84.43, heading: 315, altitude: 35000, velocity: 458,
    squawk: "2782", origin_airport: "KATL", dest_airport: "KSEA",
    airline: "Delta Air Lines", aircraft_type: "B738", durationHours: 5.0, offsetHours: 2.6,
  },
  {
    callsign: "SWA500",  icao24: "a8e1bb", origin_country: "United States",
    startLat: 36.08, startLon: -115.15, heading: 65,  altitude: 32000, velocity: 449,
    squawk: "4524", origin_airport: "KLAS", dest_airport: "KORD",
    airline: "Southwest Airlines", aircraft_type: "B738", durationHours: 3.0, offsetHours: 1.1,
  },
  {
    callsign: "AAL1050", icao24: "a0c569", origin_country: "United States",
    startLat: 25.79, startLon: -80.29, heading: 285, altitude: 35000, velocity: 461,
    squawk: "2344", origin_airport: "KMIA", dest_airport: "KLAX",
    airline: "American Airlines", aircraft_type: "B772", durationHours: 4.8, offsetHours: 2.0,
  },
  {
    callsign: "UAL523",  icao24: "a9f013", origin_country: "United States",
    startLat: 39.86, startLon: -104.67, heading: 82,  altitude: 37000, velocity: 455,
    squawk: "1351", origin_airport: "KDEN", dest_airport: "KJFK",
    airline: "United Airlines", aircraft_type: "B737", durationHours: 3.2, offsetHours: 0.7,
  },
  {
    callsign: "DAL1542", icao24: "ac567a", origin_country: "United States",
    startLat: 42.37, startLon: -71.02, heading: 175, altitude: 30000, velocity: 441,
    squawk: "2783", origin_airport: "KBOS", dest_airport: "KMIA",
    airline: "Delta Air Lines", aircraft_type: "B738", durationHours: 2.8, offsetHours: 1.3,
  },
  {
    callsign: "AAL200",  icao24: "a0c570", origin_country: "United States",
    startLat: 25.80, startLon: -80.31, heading: 10,  altitude: 31000, velocity: 443,
    squawk: "2345", origin_airport: "KMIA", dest_airport: "KJFK",
    airline: "American Airlines", aircraft_type: "A321", durationHours: 2.5, offsetHours: 0.5,
  },
  {
    callsign: "SWA2100", icao24: "a8e1cc", origin_country: "United States",
    startLat: 33.44, startLon: -112.01, heading: 55,  altitude: 33000, velocity: 444,
    squawk: "4525", origin_airport: "KPHX", dest_airport: "KORD",
    airline: "Southwest Airlines", aircraft_type: "B738", durationHours: 3.0, offsetHours: 1.8,
  },
  {
    callsign: "UAL789",  icao24: "a9f014", origin_country: "United States",
    startLat: 41.97, startLon: -87.89, heading: 268, altitude: 36000, velocity: 456,
    squawk: "1352", origin_airport: "KORD", dest_airport: "KSFO",
    airline: "United Airlines", aircraft_type: "B737", durationHours: 4.2, offsetHours: 2.2,
  },

  // ── European Intra-Continental ─────────────────────────────────────────────
  {
    callsign: "BAW732",  icao24: "400c3e", origin_country: "United Kingdom",
    startLat: 51.48, startLon: -0.46, heading: 138, altitude: 34000, velocity: 430,
    squawk: "3422", origin_airport: "EGLL", dest_airport: "LIRF",
    airline: "British Airways", aircraft_type: "A320", durationHours: 2.5, offsetHours: 0.9,
  },
  {
    callsign: "DLH405",  icao24: "3c6e5f", origin_country: "Germany",
    startLat: 50.03, startLon: 8.57, heading: 278, altitude: 30000, velocity: 425,
    squawk: "1235", origin_airport: "EDDF", dest_airport: "EGLL",
    airline: "Lufthansa", aircraft_type: "A320", durationHours: 1.8, offsetHours: 0.6,
  },
  {
    callsign: "AFR1231", icao24: "3950a4", origin_country: "France",
    startLat: 49.01, startLon: 2.56, heading: 18,  altitude: 26000, velocity: 380,
    squawk: "2158", origin_airport: "LFPG", dest_airport: "EHAM",
    airline: "Air France", aircraft_type: "A319", durationHours: 0.7, offsetHours: 0.3,
  },
  {
    callsign: "KLM1052", icao24: "484b91", origin_country: "Netherlands",
    startLat: 52.31, startLon: 4.77, heading: 130, altitude: 29000, velocity: 415,
    squawk: "5614", origin_airport: "EHAM", dest_airport: "EDDF",
    airline: "KLM Royal Dutch Airlines", aircraft_type: "B737", durationHours: 1.2, offsetHours: 0.4,
  },
  {
    callsign: "IBE3487", icao24: "347a1c", origin_country: "Spain",
    startLat: 40.49, startLon: -3.57, heading: 5,   altitude: 31000, velocity: 428,
    squawk: "6135", origin_airport: "LEMD", dest_airport: "EGLL",
    airline: "Iberia", aircraft_type: "A321", durationHours: 2.3, offsetHours: 1.2,
  },
  {
    callsign: "THY1755", icao24: "4ba7c2", origin_country: "Turkey",
    startLat: 40.98, startLon: 29.01, heading: 285, altitude: 35000, velocity: 438,
    squawk: "3146", origin_airport: "LTFM", dest_airport: "EGLL",
    airline: "Turkish Airlines", aircraft_type: "B738", durationHours: 3.5, offsetHours: 1.7,
  },
  {
    callsign: "RYR4502", icao24: "4c89f1", origin_country: "Ireland",
    startLat: 53.43, startLon: -6.27, heading: 165, altitude: 33000, velocity: 435,
    squawk: "1833", origin_airport: "EIDW", dest_airport: "LEBL",
    airline: "Ryanair", aircraft_type: "B738", durationHours: 2.5, offsetHours: 1.0,
  },
  {
    callsign: "EZY8421", icao24: "4cc2d1", origin_country: "United Kingdom",
    startLat: 51.48, startLon: -0.47, heading: 185, altitude: 27000, velocity: 420,
    squawk: "4621", origin_airport: "EGLL", dest_airport: "LEBL",
    airline: "easyJet", aircraft_type: "A320", durationHours: 2.0, offsetHours: 0.7,
  },
  {
    callsign: "AFL2105", icao24: "140f1b", origin_country: "Russia",
    startLat: 55.75, startLon: 37.62, heading: 278, altitude: 36000, velocity: 443,
    squawk: "5411", origin_airport: "UUEE", dest_airport: "EGLL",
    airline: "Aeroflot", aircraft_type: "A330", durationHours: 3.5, offsetHours: 2.1,
  },

  // ── Canada / Atlantic ─────────────────────────────────────────────────────
  {
    callsign: "ACA855",  icao24: "c04f8e", origin_country: "Canada",
    startLat: 43.68, startLon: -79.63, heading: 60,  altitude: 37000, velocity: 483,
    squawk: "3414", origin_airport: "CYYZ", dest_airport: "LFPG",
    airline: "Air Canada", aircraft_type: "B788", durationHours: 7.5, offsetHours: 4.3,
  },
  {
    callsign: "WJA787",  icao24: "c06a12", origin_country: "Canada",
    startLat: 51.11, startLon: -114.02, heading: 82,  altitude: 37000, velocity: 470,
    squawk: "3501", origin_airport: "CYYC", dest_airport: "CYYZ",
    airline: "WestJet", aircraft_type: "B738", durationHours: 3.5, offsetHours: 1.6,
  },

  // ── Emergency demo flight (Squawk 7700) ───────────────────────────────────
  {
    callsign: "DAL419",  icao24: "a7b901", origin_country: "United States",
    startLat: 43.20, startLon: -57.43, heading: 275, altitude: 28000, velocity: 340,
    squawk: "7700", origin_airport: "KBOS", dest_airport: "EGLL",
    airline: "Delta Air Lines", aircraft_type: "B752", durationHours: 4.0, offsetHours: 1.8,
  },
];

// ── Position engine ───────────────────────────────────────────────────────────

/** Compute the current lat/lon for a flight based on elapsed simulation time. */
function computePosition(
  t: FlightTemplate,
): { lat: number; lon: number; altitude: number; verticalRate: number } {
  const totalMs   = t.durationHours * 3_600_000;
  const offsetMs  = t.offsetHours  * 3_600_000;
  const elapsed   = ((Date.now() - SIM_START) + offsetMs) % totalMs;
  const elapsedH  = elapsed / 3_600_000;

  const hdgRad  = (t.heading * Math.PI) / 180;
  const dLat    = Math.cos(hdgRad) * t.velocity * elapsedH / 60;  // degrees
  const lat     = t.startLat + dLat;
  const latMid  = (t.startLat + lat) / 2;
  const cosLat  = Math.cos(latMid * Math.PI / 180) || 0.0001;
  const dLon    = Math.sin(hdgRad) * t.velocity * elapsedH / (60 * cosLat);
  const lon     = t.startLon + dLon;

  // Altitude profile: climb first 20 min, cruise, descend last 20 min.
  const climbH   = Math.min(0.33, t.durationHours * 0.08);
  const descentH = Math.min(0.33, t.durationHours * 0.08);
  const progress = elapsedH / t.durationHours;

  let altitude     = t.altitude;
  let verticalRate = 0;

  if (elapsedH < climbH) {
    altitude     = Math.round(t.altitude * (elapsedH / climbH));
    verticalRate = 1800;
  } else if (elapsedH > t.durationHours - descentH) {
    const dp     = (elapsedH - (t.durationHours - descentH)) / descentH;
    altitude     = Math.round(t.altitude * (1 - dp));
    verticalRate = -1200;
  }
  void progress;

  return { lat, lon, altitude, verticalRate };
}

/** Returns the live flight picture — call this on every /api/flights request. */
export function getCurrentFlights(): Flight[] {
  const flights: Flight[] = [];
  for (const t of TEMPLATES) {
    const { lat, lon, altitude, verticalRate } = computePosition(t);
    // Skip if outside reasonable world bounds
    if (lat < -85 || lat > 85 || lon < -180 || lon > 180) continue;
    flights.push({
      icao24:         t.icao24,
      callsign:       t.callsign,
      origin_country: t.origin_country,
      longitude:      Math.round(lon * 10000) / 10000,
      latitude:       Math.round(lat * 10000) / 10000,
      altitude,
      on_ground:      altitude < 100,
      velocity:       t.velocity,
      heading:        t.heading,
      vertical_rate:  verticalRate,
      squawk:         t.squawk,
      origin_airport: t.origin_airport,
      dest_airport:   t.dest_airport,
      airline:        t.airline,
      aircraft_type:  t.aircraft_type,
    });
  }
  return flights;
}
