// src/pages/AutoRouteGeneratorPage.jsx

import React, { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, GeoJSON } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import supabase from "../supabaseClient";

// ===== Mapbox Directions Setup =====
const MAPBOX_TOKEN =
  "pk.eyJ1IjoibW9iYml0ZWNoIiwiYSI6ImNtaTByeGNwbTBxcmYya3B6bnF5Y2oyeDAifQ.HTk3wjM4qeGclxDZ-O74Sg";

const PAGE_SIZE = 1000;

// -------- Helper functions --------

// Extract GeoJSON geometry from a grid row
function extractGeometry(row) {
  const raw = row.geometry || row.geom || row.geojson || row.geo_json;
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw);
    } catch (e) {
      console.warn("Failed to parse geometry JSON for grid id:", row.id, e);
      return null;
    }
  }
  return raw;
}

// Compute simple centroid
function getGeometryCenter(geometry) {
  if (!geometry) return null;
  try {
    let coords = [];

    if (geometry.type === "Polygon") {
      coords = geometry.coordinates[0] || [];
    } else if (geometry.type === "MultiPolygon") {
      coords = geometry.coordinates[0][0] || [];
    } else if (geometry.type === "LineString") {
      coords = geometry.coordinates || [];
    }

    if (!coords.length) return null;

    let sumLat = 0;
    let sumLng = 0;
    coords.forEach(([lng, lat]) => {
      sumLat += lat;
      sumLng += lng;
    });

    const len = coords.length;
    return {
      lat: sumLat / len,
      lng: sumLng / len,
    };
  } catch (e) {
    console.warn("Failed to compute center for geometry", e);
    return null;
  }
}

// Straight polyline
function buildLineStringFromWaypoints(waypoints) {
  return {
    type: "LineString",
    coordinates: waypoints.map((p) => [p.lng, p.lat]),
  };
}

// Mapbox Directions
async function fetchRouteFromMapbox(waypoints, profile) {
  if (!MAPBOX_TOKEN) {
    throw new Error("Mapbox token is missing");
  }
  if (!waypoints || waypoints.length < 2) {
    throw new Error("At least 2 waypoints are required for route");
  }

  const MAX_WAYPOINTS = 25;
  const trimmed = waypoints.slice(0, MAX_WAYPOINTS);
  const coords = trimmed.map((p) => `${p.lng},${p.lat}`).join(";");

  const url = `https://api.mapbox.com/directions/v5/mapbox/${profile}/${coords}?geometries=geojson&overview=full&access_token=${MAPBOX_TOKEN}`;

  const res = await fetch(url);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Mapbox error: ${res.status} ${text}`);
  }

  const json = await res.json();
  if (!json.routes || !json.routes[0]) {
    throw new Error("No route returned by Mapbox");
  }

  return json.routes[0].geometry;
}

// -------- Main component --------

const AutoRouteGeneratorPage = () => {
  const [grids, setGrids] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  const [selectedGridIds, setSelectedGridIds] = useState([]);
  const [activeGridId, setActiveGridId] = useState(null);

  const [routeMode, setRouteMode] = useState("car"); // car | bike | boat | drone
  const [routes, setRoutes] = useState([]);
  const [routeError, setRouteError] = useState("");
  const [infoMsg, setInfoMsg] = useState("");

  const [searchText, setSearchText] = useState("");
  const [filterMarket, setFilterMarket] = useState("");

  const [map, setMap] = useState(null);
  const containerRef = useRef(null);

  const [infoCard, setInfoCard] = useState({
    visible: false,
    grid: null,
    x: 0,
    y: 0,
  });

  // ---- Load grids from Supabase ----
  useEffect(() => {
    async function loadGrids() {
      try {
        setLoading(true);
        setLoadError("");

        const { data: firstPage, error, count } = await supabase
          .from("grids")
          .select("*", { count: "exact" })
          .range(0, PAGE_SIZE - 1);

        if (error) throw error;

        const total = count || (firstPage ? firstPage.length : 0);
        const allRows = [...(firstPage || [])];
        let offset = PAGE_SIZE;

        while (offset < total) {
          const { data: pageData, error: pageError } = await supabase
            .from("grids")
            .select("*")
            .range(offset, offset + PAGE_SIZE - 1);

          if (pageError) throw pageError;
          allRows.push(...(pageData || []));
          offset += PAGE_SIZE;
        }

        const enriched = allRows.map((row) => {
          const geometry = extractGeometry(row);
          const center = getGeometryCenter(geometry);
          return { ...row, geometry, center };
        });

        setGrids(enriched);
      } catch (err) {
        console.error("Error loading grids:", err);
        setLoadError(err.message || "Failed to load grids");
      } finally {
        setLoading(false);
      }
    }

    loadGrids();
  }, []);

  const loadedCount = grids.length;

  // ---- Distinct market list ----
  const marketOptions = useMemo(() => {
    const s = new Set();
    grids.forEach((g) => {
      const m = g.Market || g.market;
      if (m) s.add(m);
    });
    return Array.from(s).sort();
  }, [grids]);

  // ---- Filtered grids (market + search) ----
  const filteredGrids = useMemo(() => {
    let result = grids;

    if (filterMarket) {
      result = result.filter(
        (g) => (g.Market || g.market || "") === filterMarket
      );
    }

    if (searchText.trim()) {
      const t = searchText.toLowerCase();
      result = result.filter((g) => {
        const market = (g.Market || g.market || "").toString().toLowerCase();
        const gridId = (g.grid_id || g.gridId || "").toString().toLowerCase();
        const number = (g.Number || g.number || "").toString().toLowerCase();
        return (
          market.includes(t) || gridId.includes(t) || number.includes(t)
        );
      });
    }

    return result;
  }, [grids, filterMarket, searchText]);

  // ---- Auto zoom when market filter changes ----
  useEffect(() => {
    if (!map) return;
    if (!filteredGrids.length) return;

    try {
      const features = filteredGrids
        .filter((g) => g.geometry)
        .map((g) => g.geometry);
      if (!features.length) return;

      const fc = {
        type: "FeatureCollection",
        features: features.map((geom) => ({
          type: "Feature",
          properties: {},
          geometry: geom,
        })),
      };

      const layer = L.geoJSON(fc);
      const bounds = layer.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.2));
      }
    } catch (e) {
      console.warn("Failed to zoom to filtered market", e);
    }
  }, [map, filteredGrids]);

  // ---- Selection helpers ----
  function toggleGridSelection(gridId, multi = false) {
    setSelectedGridIds((prev) => {
      if (!multi) return [gridId];
      if (prev.includes(gridId)) return prev.filter((id) => id !== gridId);
      return [...prev, gridId];
    });
  }

  function zoomToGrid(grid) {
    if (!map || !grid.geometry) return;
    try {
      const layer = L.geoJSON(grid.geometry);
      const bounds = layer.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.2));
      } else if (grid.center) {
        map.setView([grid.center.lat, grid.center.lng], 14);
      }
    } catch (e) {
      console.warn("Failed to zoom to grid", e);
    }
  }

  // From map polygon
  function handleGridClickFromMap(grid, leafletEvent) {
    const originalEvent = leafletEvent.originalEvent;
    const isMulti =
      originalEvent && (originalEvent.ctrlKey || originalEvent.metaKey);

    toggleGridSelection(grid.id, isMulti);
    setActiveGridId(grid.id);

    let x = 0;
    let y = 0;
    if (containerRef.current && originalEvent) {
      const rect = containerRef.current.getBoundingClientRect();
      x = originalEvent.clientX - rect.left + 10;
      y = originalEvent.clientY - rect.top + 10;
    } else {
      x = 40;
      y = 40;
    }

    setInfoCard({ visible: true, grid, x, y });
    zoomToGrid(grid);
  }

  // From sidebar
  function handleGridClickFromList(grid, reactEvent) {
    const isMulti =
      reactEvent && (reactEvent.ctrlKey || reactEvent.metaKey);

    toggleGridSelection(grid.id, isMulti);
    setActiveGridId(grid.id);

    setInfoCard({
      visible: true,
      grid,
      x: window.innerWidth * 0.55,
      y: 80,
    });

    zoomToGrid(grid);
  }

  function closeInfoCard() {
    setInfoCard((prev) => ({ ...prev, visible: false }));
  }

  // ---- Waypoints from selected grids ----
  function getSelectedWaypoints() {
    const selectedGrids = grids.filter((g) => selectedGridIds.includes(g.id));

    selectedGrids.sort((a, b) => {
      const aNum = Number(a.Number || a.number || 0);
      const bNum = Number(b.Number || b.number || 0);
      if (!isNaN(aNum) && !isNaN(bNum)) return aNum - bNum;
      return (a.id || 0) - (b.id || 0);
    });

    const waypoints = selectedGrids.map((g) => g.center).filter(Boolean);
    return { selectedGrids, waypoints };
  }

  // ---- Route generation ----
  async function handleGenerateRoute() {
    setRouteError("");
    setInfoMsg("");

    const { waypoints, selectedGrids } = getSelectedWaypoints();

    if (!selectedGrids.length) {
      setRouteError("Please select at least one grid.");
      return;
    }
    if (waypoints.length < 2) {
      setRouteError(
        "At least two grids with valid centers are required to generate a route."
      );
      return;
    }

    try {
      let geometry = null;

      if (routeMode === "car" || routeMode === "bike") {
        const profile = routeMode === "car" ? "driving" : "cycling";
        try {
          geometry = await fetchRouteFromMapbox(waypoints, profile);
          setInfoMsg("Route generated using Mapbox (road-following).");
        } catch (err) {
          console.error("Mapbox routing failed, using straight route:", err);
          geometry = buildLineStringFromWaypoints(waypoints);
          setInfoMsg(
            "Mapbox routing failed, using simple straight route as fallback."
          );
        }
      } else {
        geometry = buildLineStringFromWaypoints(waypoints);
        setInfoMsg(
          routeMode === "boat"
            ? "Boat mode: straight route between grid centers."
            : "Drone mode: straight route between grid centers."
        );
      }

      const newRoute = {
        id: Date.now(),
        mode: routeMode,
        geometry,
      };

      setRoutes([newRoute]);

      // Zoom to route
      if (map && geometry) {
        const layer = L.geoJSON({
          type: "Feature",
          properties: {},
          geometry,
        });
        const bounds = layer.getBounds();
        if (bounds.isValid()) {
          map.fitBounds(bounds.pad(0.2));
        }
      }
    } catch (err) {
      console.error("Error generating route:", err);
      setRouteError(err.message || "Failed to generate route");
    }
  }

  // -------- Render --------

  return (
    <div
      ref={containerRef}
      style={{
        display: "flex",
        height: "100vh",
        width: "100%",
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
        background: "#050816",
      }}
    >
      {/* Sidebar */}
      <div
        style={{
          width: "340px",
          borderRight: "1px solid #1E2238",
          padding: "12px 10px",
          display: "flex",
          flexDirection: "column",
          background: "#070B1C",
          color: "#ffffff",
        }}
      >
        <h2
          style={{
            fontSize: "18px",
            fontWeight: 600,
            margin: "0 0 4px",
          }}
        >
          Auto Route Generator
        </h2>

        <div
          style={{
            fontSize: "12px",
            color: "#9CA3AF",
            marginBottom: "10px",
          }}
        >
          Loaded grids: <strong>{loadedCount}</strong>
          {loading && " (loading...)"}
        </div>

        {loadError && (
          <div
            style={{
              color: "#fecaca",
              fontSize: "12px",
              marginBottom: "8px",
              background: "#7f1d1d",
              padding: "6px 8px",
              borderRadius: "6px",
            }}
          >
            {loadError}
          </div>
        )}

        {/* Filters */}
        <div
          style={{
            border: "1px solid #1F2937",
            borderRadius: "8px",
            padding: "8px",
            marginBottom: "10px",
            background: "#0D1228",
          }}
        >
          <div
            style={{
              fontSize: "12px",
              fontWeight: 500,
              marginBottom: "4px",
              color: "#E5E7EB",
            }}
          >
            Filters
          </div>

          <label
            style={{
              fontSize: "11px",
              display: "block",
              marginBottom: "3px",
            }}
          >
            Market
          </label>
          <select
            value={filterMarket}
            onChange={(e) => setFilterMarket(e.target.value)}
            style={{
              width: "100%",
              padding: "4px 6px",
              fontSize: "12px",
              borderRadius: "6px",
              background: "#12172E",
              color: "#ffffff",
              border: "1px solid #2A3350",
              marginBottom: "6px",
            }}
          >
            <option value="">All markets</option>
            {marketOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <label
            style={{
              fontSize: "11px",
              display: "block",
              marginBottom: "3px",
            }}
          >
            Search (Market / Grid ID / Number)
          </label>
          <input
            type="text"
            placeholder="e.g. Anchorage, 101, AK_Grid_05"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            style={{
              width: "100%",
              padding: "5px 6px",
              fontSize: "12px",
              borderRadius: "6px",
              border: "1px solid #2A3350",
              background: "#12172E",
              color: "#ffffff",
            }}
          />
        </div>

        {/* Route settings */}
        <div
          style={{
            border: "1px solid #1F2937",
            borderRadius: "8px",
            padding: "8px",
            marginBottom: "10px",
            background: "#0D1228",
          }}
        >
          <div
            style={{
              fontSize: "12px",
              fontWeight: 500,
              marginBottom: "4px",
              color: "#E5E7EB",
            }}
          >
            Route settings
          </div>

          <label
            style={{
              fontSize: "11px",
              display: "block",
              marginBottom: "3px",
            }}
          >
            Mode
          </label>
          <select
            value={routeMode}
            onChange={(e) => setRouteMode(e.target.value)}
            style={{
              width: "100%",
              padding: "4px 6px",
              fontSize: "12px",
              borderRadius: "6px",
              background: "#12172E",
              color: "#ffffff",
              border: "1px solid #2A3350",
              marginBottom: "6px",
            }}
          >
            <option value="car">Car (road-following)</option>
            <option value="bike">Bike (road-following)</option>
            <option value="boat">Boat (straight path)</option>
            <option value="drone">Drone (straight path)</option>
          </select>

          <button
            onClick={handleGenerateRoute}
            style={{
              width: "100%",
              padding: "6px",
              fontSize: "12px",
              borderRadius: "6px",
              border: "none",
              cursor: "pointer",
              background:
                routeMode === "car" || routeMode === "bike"
                  ? "#2563eb"
                  : "#16a34a",
              color: "#fff",
              fontWeight: 600,
            }}
          >
            Generate Route for Selected Grids
          </button>

          {routeError && (
            <div
              style={{
                color: "#fed7d7",
                fontSize: "11px",
                marginTop: "6px",
              }}
            >
              {routeError}
            </div>
          )}

          {infoMsg && (
            <div
              style={{
                color: "#bbf7d0",
                fontSize: "11px",
                marginTop: "4px",
              }}
            >
              {infoMsg}
            </div>
          )}

          <div
            style={{
              fontSize: "11px",
              color: "#9CA3AF",
              marginTop: "4px",
            }}
          >
            Select grids (sidebar or map). Use CTRL for multi-select.
          </div>
        </div>

        {/* Grid list */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            border: "1px solid #2A3350",
            borderRadius: "8px",
            padding: "4px",
            background: "#0D1228",
          }}
        >
          {filteredGrids.map((grid) => {
            const isSelected = selectedGridIds.includes(grid.id);
            const isActive = grid.id === activeGridId;

            const market = grid.Market || grid.market || "-";
            const gridId = grid.grid_id || grid.gridId || grid.id;
            const number = grid.Number || grid.number || "";

            return (
              <div
                key={grid.id}
                onClick={(e) => handleGridClickFromList(grid, e)}
                style={{
                  padding: "6px 6px",
                  marginBottom: "6px",
                  borderRadius: "6px",
                  border: isActive
                    ? "1px solid #4C8BFF"
                    : isSelected
                    ? "1px solid #38bdf8"
                    : "1px solid #2A3350",
                  background: isActive
                    ? "#162244"
                    : isSelected
                    ? "#131D38"
                    : "#0F162E",
                  cursor: "pointer",
                  fontSize: "11px",
                  color: "#E5E7EB",
                }}
              >
                <div
                  style={{
                    fontWeight: 600,
                    marginBottom: "2px",
                    color: "#F9FAFB",
                  }}
                >
                  {market}
                </div>
                <div>Grid ID: {gridId}</div>
                <div>Number: {number}</div>
              </div>
            );
          })}

          {!filteredGrids.length && !loading && (
            <div
              style={{
                fontSize: "12px",
                color: "#9CA3AF",
                textAlign: "center",
                marginTop: "16px",
              }}
            >
              No grids match the filter.
            </div>
          )}
        </div>
      </div>

      {/* Map section */}
      <div style={{ flex: 1, position: "relative" }}>
        <MapContainer
          center={[61.2181, -149.9003]}
          zoom={5}
          style={{ height: "100%", width: "100%" }}
          preferCanvas={true}
          whenCreated={setMap}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {/* Grids */}
          {grids.map((grid) => {
            if (!grid.geometry) return null;
            const isActive = grid.id === activeGridId;
            const isSelected = selectedGridIds.includes(grid.id);

            return (
              <GeoJSON
                key={grid.id}
                data={grid.geometry}
                style={() => ({
                  color: isActive
                    ? "#ef4444"
                    : isSelected
                    ? "#f97316"
                    : "#2563eb",
                  weight: isActive ? 2.5 : 1,
                  fillOpacity: isActive ? 0.25 : 0.15,
                })}
                eventHandlers={{
                  click: (e) => handleGridClickFromMap(grid, e),
                }}
              />
            );
          })}

          {/* Routes */}
          {routes.map((route) => (
            <GeoJSON
              key={route.id}
              data={{
                type: "Feature",
                properties: { mode: route.mode },
                geometry: route.geometry,
              }}
              style={() => ({
                color:
                  route.mode === "car" || route.mode === "bike"
                    ? "#dc2626"
                    : "#16a34a",
                weight: 3,
              })}
            />
          ))}
        </MapContainer>

        {/* Info card on map */}
        {infoCard.visible && infoCard.grid && (
          <div
            style={{
              position: "absolute",
              left: infoCard.x,
              top: infoCard.y,
              background: "#020617",
              borderRadius: "8px",
              boxShadow: "0 4px 12px rgba(15, 23, 42, 0.5)",
              padding: "8px 10px",
              fontSize: "11px",
              minWidth: "180px",
              zIndex: 1000,
              color: "#E5E7EB",
              border: "1px solid #1E293B",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "4px",
              }}
            >
              <div
                style={{
                  fontWeight: 600,
                  fontSize: "12px",
                  color: "#F9FAFB",
                }}
              >
                Grid Info
              </div>
              <button
                onClick={closeInfoCard}
                style={{
                  border: "none",
                  background: "transparent",
                  cursor: "pointer",
                  fontSize: "12px",
                  color: "#9CA3AF",
                }}
              >
                ✕
              </button>
            </div>
            <div>
              <strong>Market:</strong>{" "}
              {infoCard.grid.Market || infoCard.grid.market || "-"}
            </div>
            <div>
              <strong>Grid ID:</strong>{" "}
              {infoCard.grid.grid_id ||
                infoCard.grid.gridId ||
                infoCard.grid.id}
            </div>
            <div>
              <strong>Number:</strong>{" "}
              {infoCard.grid.Number || infoCard.grid.number || "-"}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AutoRouteGeneratorPage;
