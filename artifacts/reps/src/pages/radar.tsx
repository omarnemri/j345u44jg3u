import { useEffect, useRef, useState, useCallback } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import PortalShell from "@/components/portal-shell";

// ── Types ────────────────────────────────────────────────────────────────────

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

interface RadarAlert {
  id: string;
  callsign: string;
  squawk: string;
  message: string;
  timestamp: string;
  lat: number;
  lon: number;
}

/** Per-flight interpolated state (what's actually rendered on the map). */
interface FlightRenderState {
  lat: number;
  lng: number;
  heading: number;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function squawkDescription(squawk: string): string {
  if (squawk === "7700") return "EMERGENCY DECLARED";
  if (squawk === "7600") return "RADIO FAILURE";
  if (squawk === "7500") return "HIJACK ALERT";
  return "ANOMALY DETECTED";
}

/** Lerp angle along the shortest arc (handles 350°→10° correctly). */
function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + 540) % 360) - 180;
  return (a + diff * t + 360) % 360;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Build a DivIcon for a flight.
 *
 * Normal:  white (dark mode) / black (light mode)
 * Alert:   always red (visible on both tile styles)
 */
function planeIcon(
  heading: number,
  isAlert: boolean,
  isDark: boolean,
): L.DivIcon {
  const color = isAlert ? "#ff3333" : isDark ? "#ffffff" : "#000000";
  const glow = isAlert
    ? "filter:drop-shadow(0 0 6px #ff4444);"
    : isDark
    ? "filter:drop-shadow(0 0 3px rgba(255,255,255,0.6));"
    : "filter:drop-shadow(0 0 2px rgba(0,0,0,0.4));";
  const anim = isAlert ? "animation:radarBlink 0.9s step-end infinite;" : "";
  return L.divIcon({
    html: `<span style="display:block;color:${color};font-size:18px;line-height:1;transform:rotate(${Math.round(heading)}deg);${glow}${anim}user-select:none;transition:transform 0.8s linear;">✈</span>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
    className: "",
  });
}

function popupContent(f: Flight, isDark: boolean): string {
  const bg      = isDark ? "#080808" : "#f8f8f8";
  const fg      = isDark ? "#e0e0e0" : "#1a1a1a";
  const labelFg = isDark ? "#555"    : "#888";
  const accent  = "#00e5ff";

  const squawkHtml =
    f.squawk === "7700"
      ? `<span style="color:#ff4444;font-weight:bold;">⚠ 7700 EMERGENCY</span>`
      : f.squawk === "7600"
      ? `<span style="color:#ffaa00;font-weight:bold;">⚠ 7600 RADIO FAIL</span>`
      : f.squawk === "7500"
      ? `<span style="color:#ff4444;font-weight:bold;">⚠ 7500 HIJACK</span>`
      : `<span style="color:#00ff88;">${f.squawk} NORM</span>`;

  return `<div style="font-family:'Spline Sans Mono',monospace;font-size:11px;color:${fg};background:${bg};border:1px solid ${accent}22;padding:10px 12px;min-width:210px;line-height:2;">
      <div style="color:${accent};font-weight:bold;font-size:13px;border-bottom:1px solid ${isDark ? "#1a1a1a" : "#e0e0e0"};padding-bottom:5px;margin-bottom:7px;letter-spacing:.1em;">✈ ${f.callsign.trim()}</div>
      <div><span style="color:${labelFg};width:80px;display:inline-block;">AIRLINE</span>${f.airline}</div>
      <div><span style="color:${labelFg};width:80px;display:inline-block;">ROUTE</span>${f.origin_airport} → ${f.dest_airport}</div>
      <div><span style="color:${labelFg};width:80px;display:inline-block;">ALT</span><span style="color:#ffd700;">${f.altitude.toLocaleString()} ft</span></div>
      <div><span style="color:${labelFg};width:80px;display:inline-block;">SPEED</span>${f.velocity} kts</div>
      <div><span style="color:${labelFg};width:80px;display:inline-block;">HEADING</span>${Math.round(f.heading)}°</div>
      <div><span style="color:${labelFg};width:80px;display:inline-block;">SQUAWK</span>${squawkHtml}</div>
      <div><span style="color:${labelFg};width:80px;display:inline-block;">POS</span>${f.latitude.toFixed(3)}° ${f.longitude.toFixed(3)}°</div>
    </div>`;
}

// ── Component ────────────────────────────────────────────────────────────────

export default function RadarPage() {
  const mapContainerRef   = useRef<HTMLDivElement>(null);
  const mapRef            = useRef<L.Map | null>(null);
  const markersLayerRef   = useRef<L.LayerGroup | null>(null);
  const seenAlertsRef     = useRef<Set<string>>(new Set());

  // Live-flight data from the API (target positions).
  const targetFlightsRef  = useRef<Map<string, Flight>>(new Map());
  // Current interpolated render state per icao24.
  const renderStateRef    = useRef<Map<string, FlightRenderState>>(new Map());
  // Persistent Leaflet Marker per icao24.
  const markerMapRef      = useRef<Map<string, L.Marker>>(new Map());
  // Interpolation fraction advances 1/30 per second (targeting 30s API cycle).
  const interpFracRef     = useRef(0);
  const interpTimerRef    = useRef<ReturnType<typeof setInterval> | null>(null);

  const [flights, setFlights]                 = useState<Flight[]>([]);
  const [alerts, setAlerts]                   = useState<RadarAlert[]>([]);
  const [lastUpdate, setLastUpdate]           = useState<string | null>(null);
  const [loading, setLoading]                 = useState(true);
  const [alertPanelOpen, setAlertPanelOpen]   = useState(true);
  const [selectedFlight, setSelectedFlight]   = useState<string | null>(null);
  const [isDark, setIsDark]                   = useState(
    () => document.documentElement.classList.contains("dark"),
  );
  const [searchQuery, setSearchQuery]         = useState("");
  const [searchResults, setSearchResults]     = useState<Flight[]>([]);
  const [searchOpen, setSearchOpen]           = useState(false);

  const isDarkRef = useRef(isDark);
  useEffect(() => { isDarkRef.current = isDark; }, [isDark]);

  // ── Track theme changes ───────────────────────────────────────────────────
  useEffect(() => {
    const obs = new MutationObserver(() => {
      const dark = document.documentElement.classList.contains("dark");
      setIsDark(dark);
    });
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => obs.disconnect();
  }, []);

  // ── Re-color all markers when theme switches ──────────────────────────────
  useEffect(() => {
    for (const [icao24, marker] of markerMapRef.current) {
      const f = targetFlightsRef.current.get(icao24);
      if (!f) continue;
      const isAlert = ["7700", "7600", "7500"].includes(f.squawk);
      const rs      = renderStateRef.current.get(icao24);
      const heading = rs?.heading ?? f.heading;
      marker.setIcon(planeIcon(heading, isAlert, isDark));
    }
  }, [isDark]);

  // ── Initialize Leaflet map once ───────────────────────────────────────────
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [45, -30],
      zoom: 3,
      zoomControl: false,
      attributionControl: false,
    });

    // Swap tile layer based on theme; we'll store refs to both.
    const darkTiles = L.tileLayer(
      "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
      { subdomains: "abcd", maxZoom: 18 },
    );
    const lightTiles = L.tileLayer(
      "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
      { subdomains: "abcd", maxZoom: 18 },
    );

    const activeTile = isDarkRef.current ? darkTiles : lightTiles;
    activeTile.addTo(map);

    // Swap tile layers on theme change.
    let currentTile = activeTile;
    const handleThemeTile = () => {
      const dark = document.documentElement.classList.contains("dark");
      const next = dark ? darkTiles : lightTiles;
      if (next !== currentTile) {
        map.removeLayer(currentTile);
        next.addTo(map);
        currentTile = next;
      }
    };
    window.addEventListener("theme-change", handleThemeTile);

    L.control
      .attribution({ position: "bottomleft", prefix: false })
      .addAttribution(
        '<span style="opacity:.4;font-family:monospace;font-size:9px;">© OpenStreetMap · © CARTO · REPs RADAR</span>',
      )
      .addTo(map);

    L.control.zoom({ position: "bottomright" }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    mapRef.current           = map;
    markersLayerRef.current  = markersLayer;

    return () => {
      window.removeEventListener("theme-change", handleThemeTile);
      map.remove();
      mapRef.current          = null;
      markersLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Interpolation tick (runs every 1 second) ──────────────────────────────
  const startInterpolation = useCallback(() => {
    if (interpTimerRef.current) clearInterval(interpTimerRef.current);
    interpFracRef.current = 0;

    interpTimerRef.current = setInterval(() => {
      interpFracRef.current = Math.min(interpFracRef.current + 1 / 30, 1);
      const t = interpFracRef.current;

      for (const [icao24, target] of targetFlightsRef.current) {
        const rs      = renderStateRef.current.get(icao24);
        const marker  = markerMapRef.current.get(icao24);
        if (!rs || !marker) continue;

        const newLat     = lerp(rs.lat, target.latitude, t);
        const newLng     = lerp(rs.lng, target.longitude, t);
        const newHeading = lerpAngle(rs.heading, target.heading, t);

        renderStateRef.current.set(icao24, {
          lat:     newLat,
          lng:     newLng,
          heading: newHeading,
        });

        marker.setLatLng([newLat, newLng]);

        const isAlert = ["7700", "7600", "7500"].includes(target.squawk);
        marker.setIcon(planeIcon(newHeading, isAlert, isDarkRef.current));
      }
    }, 1000);
  }, []);

  useEffect(() => {
    return () => {
      if (interpTimerRef.current) clearInterval(interpTimerRef.current);
    };
  }, []);

  // ── Update markers when flights arrive from API ───────────────────────────
  useEffect(() => {
    if (!markersLayerRef.current) return;

    const layer   = markersLayerRef.current;
    const newKeys = new Set(flights.map((f) => f.icao24));

    // Remove departed flights.
    for (const [icao24, marker] of markerMapRef.current) {
      if (!newKeys.has(icao24)) {
        layer.removeLayer(marker);
        markerMapRef.current.delete(icao24);
        renderStateRef.current.delete(icao24);
        targetFlightsRef.current.delete(icao24);
      }
    }

    for (const f of flights) {
      targetFlightsRef.current.set(f.icao24, f);
      const isAlert = ["7700", "7600", "7500"].includes(f.squawk);

      if (markerMapRef.current.has(f.icao24)) {
        // Existing marker: interpolation loop will move it; just update popup.
        const marker = markerMapRef.current.get(f.icao24)!;
        marker.getPopup()?.setContent(popupContent(f, isDarkRef.current));
      } else {
        // New marker: seed render state at current API position.
        renderStateRef.current.set(f.icao24, {
          lat:     f.latitude,
          lng:     f.longitude,
          heading: f.heading,
        });

        const marker = L.marker([f.latitude, f.longitude], {
          icon: planeIcon(f.heading, isAlert, isDarkRef.current),
        });
        marker.bindPopup(popupContent(f, isDarkRef.current), {
          maxWidth: 280,
          className: "radar-popup",
        });
        marker.on("click", () => setSelectedFlight(f.callsign.trim()));
        layer.addLayer(marker);
        markerMapRef.current.set(f.icao24, marker);
      }
    }

    // Reset interpolation so it glides from current rendered pos → new targets.
    startInterpolation();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flights]);

  // ── Fetch flights ─────────────────────────────────────────────────────────
  const fetchFlights = useCallback(async () => {
    try {
      const res  = await fetch("/api/flights");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as Flight[];
      setFlights(data);
      setLastUpdate(new Date().toLocaleTimeString());

      const newAlerts: RadarAlert[] = [];
      for (const f of data) {
        if (["7700", "7600", "7500"].includes(f.squawk)) {
          const key = `${f.icao24}-${f.squawk}`;
          if (!seenAlertsRef.current.has(key)) {
            seenAlertsRef.current.add(key);
            newAlerts.push({
              id:        key,
              callsign:  f.callsign.trim(),
              squawk:    f.squawk,
              message:   squawkDescription(f.squawk),
              timestamp: new Date().toISOString(),
              lat:       f.latitude,
              lon:       f.longitude,
            });
          }
        }
      }
      if (newAlerts.length > 0) {
        setAlerts((prev) => [...newAlerts, ...prev].slice(0, 30));
        setAlertPanelOpen(true);
      }
    } catch (err) {
      console.error("Radar: flight fetch error", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFlights();
    const id = setInterval(fetchFlights, 30_000);
    return () => clearInterval(id);
  }, [fetchFlights]);

  // ── Search ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const q = searchQuery.trim().toLowerCase();
    setSearchResults(
      flights
        .filter(
          (f) =>
            f.callsign.trim().toLowerCase().includes(q) ||
            f.airline.toLowerCase().includes(q),
        )
        .slice(0, 8),
    );
  }, [searchQuery, flights]);

  const focusFlight = useCallback(
    (lat: number, lon: number, icao24?: string) => {
      mapRef.current?.setView([lat, lon], 7, { animate: true });
      if (icao24) {
        const marker = markerMapRef.current.get(icao24);
        if (marker) {
          setTimeout(() => marker.openPopup(), 600);
        }
      }
    },
    [],
  );

  const selectSearchResult = (f: Flight) => {
    setSearchQuery(f.callsign.trim());
    setSearchResults([]);
    setSearchOpen(false);
    setSelectedFlight(f.callsign.trim());
    focusFlight(f.latitude, f.longitude, f.icao24);
  };

  const alertFlights = flights.filter((f) =>
    ["7700", "7600", "7500"].includes(f.squawk),
  );

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <PortalShell>
      <div className="h-full flex flex-col font-mono">

        {/* ── Status bar ─────────────────────────────────────────────────── */}
        <div className="h-10 flex items-center px-3 border-b border-border shrink-0 gap-2 text-xs overflow-x-auto">
          <span className="bg-primary text-primary-foreground px-2 py-0.5 font-bold tracking-widest uppercase shrink-0">
            RADAR_ACTIVE
          </span>

          <span className="text-muted-foreground shrink-0">
            CONTACTS:{" "}
            <span className="text-primary font-bold">{flights.length}</span>
          </span>

          {alertFlights.length > 0 && (
            <span className="animate-pulse text-red-500 font-bold border border-red-500/70 px-2 py-0.5 shrink-0">
              ⚠ ALERTS: {alertFlights.length}
            </span>
          )}

          <span className="text-muted-foreground hidden md:block shrink-0">
            FREQ: <span className="text-primary">1090 MHz ADS-B</span>
          </span>

          {loading && (
            <span className="text-muted-foreground animate-pulse shrink-0">
              SCANNING...
            </span>
          )}
          {lastUpdate && !loading && (
            <span className="text-muted-foreground hidden lg:block shrink-0">
              LAST_SWEEP:{" "}
              <span className="text-primary">{lastUpdate}</span>
            </span>
          )}

          <div className="ml-auto flex gap-2 shrink-0">
            <button
              onClick={fetchFlights}
              className="uppercase tracking-widest text-xs border border-border px-2 py-0.5 hover:bg-secondary transition-colors font-bold"
            >
              [RESCAN]
            </button>
            <button
              onClick={() => setAlertPanelOpen((v) => !v)}
              className={`uppercase tracking-widest text-xs border px-2 py-0.5 font-bold transition-colors ${
                alerts.length > 0
                  ? "border-red-500/70 text-red-500 hover:bg-red-500/10"
                  : "border-border hover:bg-secondary"
              }`}
            >
              [{alertPanelOpen ? "HIDE" : "SHOW"}_ALERTS]
            </button>
          </div>
        </div>

        {/* ── Main area ──────────────────────────────────────────────────── */}
        <div className="flex-1 min-h-0 flex">

          {/* Map */}
          <div className="flex-1 min-h-0 relative">
            <div ref={mapContainerRef} className="absolute inset-0" />

            {/* ── Search overlay (top-left) ─────────────────────────────── */}
            <div className="absolute top-3 left-3 z-[1000] w-56 sm:w-64 font-mono">
              <div className="relative">
                <input
                  type="text"
                  placeholder="SEARCH CALLSIGN / AIRLINE"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onFocus={() => setSearchOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setSearchQuery("");
                      setSearchResults([]);
                      setSearchOpen(false);
                    }
                    if (e.key === "Enter" && searchResults.length > 0) {
                      selectSearchResult(searchResults[0]!);
                    }
                  }}
                  className="w-full bg-background/90 backdrop-blur border border-border text-foreground placeholder:text-muted-foreground text-[11px] px-3 py-2 outline-none focus:border-primary transition-colors tracking-wider uppercase font-mono"
                  style={{ boxShadow: "0 2px 12px rgba(0,0,0,0.5)" }}
                />
                {/* Search icon */}
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground text-[10px] pointer-events-none select-none">
                  ⌕
                </span>
              </div>

              {/* Dropdown results */}
              {searchOpen && searchResults.length > 0 && (
                <div
                  className="border border-border border-t-0 bg-background/95 backdrop-blur overflow-hidden"
                  style={{ boxShadow: "0 6px 20px rgba(0,0,0,0.6)" }}
                >
                  {searchResults.map((f) => {
                    const isAlert = ["7700", "7600", "7500"].includes(f.squawk);
                    return (
                      <button
                        key={f.icao24}
                        onClick={() => selectSearchResult(f)}
                        className="w-full flex items-center gap-2 px-3 py-2 border-b border-border/50 last:border-0 hover:bg-secondary/30 transition-colors text-left"
                      >
                        <span
                          className={`text-sm ${isAlert ? "text-red-500 animate-pulse" : "text-primary"}`}
                        >
                          ✈
                        </span>
                        <div className="min-w-0">
                          <div
                            className={`text-[11px] font-bold tracking-widest ${isAlert ? "text-red-400" : "text-foreground"}`}
                          >
                            {f.callsign.trim()}
                          </div>
                          <div className="text-[10px] text-muted-foreground truncate">
                            {f.airline} · {f.altitude.toLocaleString()}ft
                          </div>
                        </div>
                        {isAlert && (
                          <span className="ml-auto text-[9px] text-red-500 border border-red-500/50 px-1 shrink-0">
                            {f.squawk}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* No results */}
              {searchOpen && searchQuery.trim() && searchResults.length === 0 && (
                <div
                  className="border border-border border-t-0 bg-background/95 backdrop-blur px-3 py-2 text-[10px] text-muted-foreground tracking-wider uppercase"
                  style={{ boxShadow: "0 6px 20px rgba(0,0,0,0.6)" }}
                >
                  NO CONTACTS FOUND
                </div>
              )}
            </div>

            {/* Map legend (bottom-left, above attribution) */}
            <div className="absolute bottom-8 left-2 z-[999] font-mono text-[10px] bg-background/80 backdrop-blur border border-border px-3 py-2 leading-6 pointer-events-none">
              <div className="text-primary font-bold tracking-widest mb-1">LEGEND</div>
              <div className="flex items-center gap-1.5">
                <span style={{ color: isDark ? "#ffffff" : "#000000" }}>✈</span>
                <span className="text-muted-foreground">Normal flight</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span style={{ color: "#ff3333" }}>✈</span>
                <span className="text-red-400">Emergency squawk</span>
              </div>
              <div className="text-muted-foreground mt-1 text-[9px]">Click plane for details</div>
            </div>

            {/* Scanning overlay */}
            {loading && (
              <div className="absolute inset-0 z-[998] flex items-center justify-center bg-black/60 font-mono text-primary text-sm tracking-widest animate-pulse pointer-events-none">
                SCANNING AIRSPACE...
              </div>
            )}
          </div>

          {/* ── Alert & contacts panel ──────────────────────────────────── */}
          {alertPanelOpen && (
            <div className="w-64 xl:w-72 shrink-0 border-l border-border flex flex-col bg-background text-xs font-mono overflow-hidden">

              {/* Alert log header */}
              <div className="h-8 flex items-center px-3 border-b border-border shrink-0">
                <span
                  className={`font-bold uppercase tracking-widest ${
                    alerts.length > 0 ? "text-red-500" : "text-muted-foreground"
                  }`}
                >
                  ALERT_LOG
                </span>
                {alerts.length > 0 && (
                  <span className="ml-1 text-red-500 animate-pulse font-bold">
                    ({alerts.length})
                  </span>
                )}
                <button
                  onClick={() => {
                    setAlerts([]);
                    seenAlertsRef.current.clear();
                  }}
                  className="ml-auto text-muted-foreground hover:text-foreground transition-colors"
                >
                  [CLR]
                </button>
              </div>

              {/* Alert entries */}
              <div className="overflow-y-auto" style={{ maxHeight: "220px" }}>
                {alerts.length === 0 ? (
                  <div className="p-4 text-muted-foreground uppercase tracking-wider text-center mt-2">
                    <div className="text-xl mb-1 text-primary">◉</div>
                    <div>NO ALERTS</div>
                    <div className="text-[10px] mt-0.5">All squawks nominal</div>
                  </div>
                ) : (
                  alerts.map((alert) => (
                    <button
                      key={alert.id}
                      className="w-full text-left border-b border-border px-3 py-2 hover:bg-red-500/5 transition-colors"
                      onClick={() => {
                        const f = [...targetFlightsRef.current.values()].find(
                          (x) => x.callsign.trim() === alert.callsign,
                        );
                        focusFlight(alert.lat, alert.lon, f?.icao24);
                      }}
                    >
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className="animate-pulse text-red-500 font-bold">⚠</span>
                        <span className="text-red-400 font-bold">{alert.callsign}</span>
                        <span className="ml-auto border border-red-500/40 px-1 text-[10px] text-red-400">
                          {alert.squawk}
                        </span>
                      </div>
                      <div className="text-red-300 uppercase tracking-wider text-[10px]">
                        {alert.message}
                      </div>
                      <div className="text-muted-foreground text-[10px] mt-0.5">
                        {new Date(alert.timestamp).toLocaleTimeString()}
                      </div>
                    </button>
                  ))
                )}
              </div>

              {/* Active contacts list */}
              <div className="border-t border-border flex-1 flex flex-col min-h-0">
                <div className="h-7 flex items-center px-3 border-b border-border shrink-0">
                  <span className="text-muted-foreground uppercase tracking-widest text-[10px]">
                    CONTACTS ({flights.length})
                  </span>
                </div>
                <div className="overflow-y-auto flex-1">
                  {flights.map((f) => {
                    const isAlert = ["7700", "7600", "7500"].includes(f.squawk);
                    const active  = selectedFlight === f.callsign.trim();
                    return (
                      <button
                        key={f.icao24}
                        className={`w-full flex items-center gap-2 px-3 py-1.5 border-b border-border/40 hover:bg-secondary/20 cursor-pointer transition-colors text-left ${
                          active ? "bg-primary/5" : ""
                        }`}
                        onClick={() => {
                          setSelectedFlight(f.callsign.trim());
                          focusFlight(f.latitude, f.longitude, f.icao24);
                        }}
                      >
                        <span
                          style={{ color: isAlert ? "#ff3333" : isDark ? "#ffffff" : "#000000" }}
                          className={isAlert ? "animate-pulse" : ""}
                        >
                          ✈
                        </span>
                        <span
                          className={`font-bold truncate ${
                            isAlert ? "text-red-400" : "text-foreground"
                          }`}
                        >
                          {f.callsign.trim()}
                        </span>
                        <span className="ml-auto text-muted-foreground text-[10px] shrink-0">
                          {f.altitude.toLocaleString()}ft
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bottom: terminal hint */}
              <div className="border-t border-border px-3 py-2 shrink-0">
                <div className="text-muted-foreground text-[10px] leading-5">
                  <div className="text-primary/60 font-bold mb-0.5 uppercase tracking-widest">
                    TERMINAL CMDS
                  </div>
                  <div>radar --scan</div>
                  <div>radio --listen &lt;id&gt;</div>
                  <div>track --flight &lt;id&gt;</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </PortalShell>
  );
}
