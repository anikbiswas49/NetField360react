// AutoRouteGeneratorPage.jsx
import React, { useEffect, useMemo, useState } from "react";
import {
  Polygon,
  Polyline,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import JSZip from "jszip";
import supabase from "../supabaseClient";
import UnifiedMap from "../map/UnifiedMap.jsx";

/* ============================================================
   🔵 BASIC GEO HELPERS
============================================================ */

function geoJsonToLatLngs(geom) {
  if (!geom) return [];
  if (geom.type === "Polygon") {
    return geom.coordinates[0].map(([lng, lat]) => [lat, lng]);
  }
  if (geom.type === "MultiPolygon") {
    const ring = geom.coordinates?.[0]?.[0] || [];
    return ring.map(([lng, lat]) => [lat, lng]);
  }
  return [];
}

function pointInPolygon(point, polygon) {
  const [lat, lng] = point;
  let inside = false;

  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [latI, lngI] = polygon[i];
    const [latJ, lngJ] = polygon[j];

    const intersect =
      (lngI > lng) !== (lngJ > lng) &&
      lat < ((latJ - latI) * (lng - lngI)) / (lngJ - lngI + 1e-10) + latI;

    if (intersect) inside = !inside;
  }
  return inside;
}

/* ============================================================
   🔵 ZIGZAG GENERATOR
============================================================ */

function generateZigZagRoute(polygon, spacingMeters, orientation) {
  if (!polygon || polygon.length < 3) return [];
  const lats = polygon.map((p) => p[0]);
  const lngs = polygon.map((p) => p[1]);

  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const avgLat = (minLat + maxLat) / 2;

  const mPerDegLat = 111320;
  const mPerDegLng = 111320 * Math.cos((avgLat * Math.PI) / 180);

  let mode = orientation;
  if (mode === "auto") {
    const latSpan = maxLat - minLat;
    const lngSpan = maxLng - minLng;
    mode = lngSpan > latSpan ? "horizontal" : "vertical";
  }

  const stripes = [];
  let idx = 0;

  if (mode === "horizontal") {
    const delta = spacingMeters / mPerDegLat;
    for (let lat = minLat + delta / 2; lat <= maxLat; lat += delta) {
      const row = [];
      const steps = 200;
      const stepLng = (maxLng - minLng) / steps;

      for (let i = 0; i <= steps; i++) {
        const lng = minLng + i * stepLng;
        const pt = [lat, lng];
        if (pointInPolygon(pt, polygon)) row.push(pt);
      }

      if (row.length) {
        if (idx % 2 === 1) row.reverse();
        stripes.push(row);
        idx++;
      }
    }
  } else {
    const delta = spacingMeters / mPerDegLng;
    for (let lng = minLng + delta / 2; lng <= maxLng; lng += delta) {
      const col = [];
      const steps = 200;
      const stepLat = (maxLat - minLat) / steps;

      for (let i = 0; i <= steps; i++) {
        const lat = minLat + i * stepLat;
        const pt = [lat, lng];
        if (pointInPolygon(pt, polygon)) col.push(pt);
      }

      if (col.length) {
        if (idx % 2 === 1) col.reverse();
        stripes.push(col);
        idx++;
      }
    }
  }

  const route = [];
  stripes.forEach((s, i) => {
    if (i > 0) {
      const last = route[route.length - 1];
      const first = s[0];
      if (last && (last[0] !== first[0] || last[1] !== first[1])) {
        route.push(first);
      }
    }
    route.push(...s);
  });

  return route;
}

/* ============================================================
   🔵 KML / HTML HELPERS
============================================================ */

function sanitizeForFilename(text) {
  if (!text) return "";
  return String(text)
    .trim()
    .replace(/[\/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, "_");
}

function buildKmlString(gridLatLngs, routePoints, name) {
  const polygonCoords = gridLatLngs
    .map(([lat, lng]) => `${lng},${lat},0`)
    .join(" ");

  const routeCoords = routePoints
    .map(([lat, lng]) => `${lng},${lat},0`)
    .join(" ");

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>${name}</name>
  <Placemark>
    <name>Grid</name>
    <Polygon>
      <outerBoundaryIs>
        <LinearRing><coordinates>${polygonCoords}</coordinates></LinearRing>
      </outerBoundaryIs>
    </Polygon>
  </Placemark>
  <Placemark>
    <name>Route</name>
    <LineString>
      <coordinates>${routeCoords}</coordinates>
    </LineString>
  </Placemark>
</Document>
</kml>`;
}

function buildHtmlString(gridLatLngs, routePoints, title) {
  const gridJson = JSON.stringify(gridLatLngs || []);
  const routeJson = JSON.stringify(routePoints || []);

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>${title}</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet/dist/leaflet.css" />
<style>html,body,#map{height:100%;margin:0}</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet/dist/leaflet.js"></script>
<script>
var grid=${gridJson};
var route=${routeJson};
var map=L.map("map");
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png").addTo(map);
var g=null,r=null;
if(grid.length>2){
g=L.polygon(grid,{color:"#1d4ed8"}).addTo(map);
}
if(route.length>1){
r=L.polyline(route,{weight:3,color:"red"}).addTo(map);
}
var b=null;
if(g)b=g.getBounds();
if(r){
if(b)b.extend(r.getBounds());
else b=r.getBounds();
}
if(b)map.fitBounds(b); else map.setView([0,0],2);
</script>
</body>
</html>`;
}

/* ============================================================
   🌍 DOWNLOAD HELPERS
============================================================ */

function downloadBlobFile(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
/* ============================================================
   🔵 DISTANCE & ROAD GRAPH HELPERS
============================================================ */

function distanceMeters(a, b) {
  const [lat1, lng1] = a;
  const [lat2, lng2] = b;
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const s1 =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(s1), Math.sqrt(1 - s1));
  return R * c;
}

function getPolygonCenter(polygon) {
  if (!polygon || !polygon.length) return [0, 0];
  let lat = 0,
    lng = 0;
  polygon.forEach(([a, b]) => {
    lat += a;
    lng += b;
  });
  return [lat / polygon.length, lng / polygon.length];
}

function nodeKey(lat, lng) {
  return `${lat.toFixed(6)},${lng.toFixed(6)}`;
}

function buildRoadGraphFromWays(ways) {
  const nodes = {};
  const adj = {};
  const MIN_LEN = 5;

  for (const w of ways) {
    const geom = w.geometry;
    if (!Array.isArray(geom) || geom.length < 2) continue;

    for (let i = 1; i < geom.length; i++) {
      const a = geom[i - 1];
      const b = geom[i];

      const len = distanceMeters([a.lat, a.lon], [b.lat, b.lon]);
      if (len < MIN_LEN) continue;

      const idA = nodeKey(a.lat, a.lon);
      const idB = nodeKey(b.lat, b.lon);

      if (!nodes[idA]) nodes[idA] = { lat: a.lat, lng: a.lon };
      if (!nodes[idB]) nodes[idB] = { lat: b.lat, lng: b.lon };

      if (!adj[idA]) adj[idA] = [];
      if (!adj[idB]) adj[idB] = [];

      const key = idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`;

      adj[idA].push({ to: idB, length: len, key });
      adj[idB].push({ to: idA, length: len, key });
    }
  }

  return { nodes, adj };
}

function getConnectedComponents(graph) {
  const { nodes, adj } = graph;
  const visited = new Set();
  const components = [];

  for (const id of Object.keys(nodes)) {
    if (visited.has(id)) continue;

    const q = [id];
    const comp = [];
    visited.add(id);

    while (q.length) {
      const cur = q.shift();
      comp.push(cur);
      const neighbors = adj[cur] || [];
      neighbors.forEach((n) => {
        if (!visited.has(n.to)) {
          visited.add(n.to);
          q.push(n.to);
        }
      });
    }

    let lat = 0,
      lng = 0;
    comp.forEach((nid) => {
      lat += nodes[nid].lat;
      lng += nodes[nid].lng;
    });

    components.push({
      nodes: comp,
      center: [lat / comp.length, lng / comp.length],
    });
  }

  return components;
}

function findClosestNodeInComponent(graph, component, target) {
  const { nodes } = graph;
  const [tLat, tLng] = target;
  let best = component.nodes[0];
  let dMin = Infinity;

  component.nodes.forEach((id) => {
    const n = nodes[id];
    const d = distanceMeters([n.lat, n.lng], [tLat, tLng]);
    if (d < dMin) {
      dMin = d;
      best = id;
    }
  });

  return best;
}

function buildRouteForComponent(graph, component, startNodeId) {
  const { nodes, adj } = graph;
  const visited = new Set();
  const routeList = [];

  function dfs(id) {
    const neighbors = (adj[id] || []).slice().sort((a, b) => a.length - b.length);

    for (const n of neighbors) {
      if (visited.has(n.key)) continue;
      visited.add(n.key);

      if (!routeList.length || routeList[routeList.length - 1] !== id) {
        routeList.push(id);
      }

      dfs(n.to);
      routeList.push(id);
    }
  }

  dfs(startNodeId);

  const coords = [];
  let lastLat = null,
    lastLng = null;

  routeList.forEach((id) => {
    const n = nodes[id];
    if (!n) return;
    if (n.lat === lastLat && n.lng === lastLng) return;
    coords.push([n.lat, n.lng]);
    lastLat = n.lat;
    lastLng = n.lng;
  });

  return coords;
}

/* ============================================================
   🔵 HIGHWAY FILTERS & OVERPASS
============================================================ */

function getHighwayFilterForCoverage(mode) {
  switch (mode) {
    case "dense":
      return '["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified)$"]';
    case "sector":
      return '["highway"~"^(primary|secondary|tertiary)$"]';
    case "highways":
      return '["highway"~"^(motorway|trunk|primary)$"]';
    case "perimeter":
      return '["highway"~"^(primary|secondary|tertiary|residential|unclassified)$"]';
    default:
      return '["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified)$"]';
  }
}

function closePolygonIfNeeded(list) {
  if (!list || list.length < 3) return list || [];
  const first = list[0];
  const last = list[list.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) return list;
  return [...list, first];
}

function expandPolygon(latlngs, meters = 250) {
  if (!latlngs || latlngs.length < 3) return latlngs || [];
  const R = 6378137;
  return closePolygonIfNeeded(
    latlngs.map(([lat, lng]) => {
      const dLat = (meters / R) * (180 / Math.PI);
      const dLng =
        (meters / (R * Math.cos((lat * Math.PI) / 180))) * (180 / Math.PI);
      return [lat + dLat, lng + dLng];
    })
  );
}

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
];

function buildOverpassQueryForGrid(polygon, mode, addAround) {
  if (!polygon || polygon.length < 3) return null;

  const poly = closePolygonIfNeeded(polygon);
  const polyString = poly.map(([lat, lng]) => `${lat} ${lng}`).join(" ");

  const filter = getHighwayFilterForCoverage(mode);

  const inside = `way${filter}(poly:"${polyString}");`;
  const around = addAround
    ? `way${filter}(around:30)(poly:"${polyString}");`
    : "";

  return `
  [out:json][timeout:25];
  (
    ${inside}
    ${around}
  );
  out geom;`;
}

async function runOverpass(query) {
  if (!query) return [];
  for (const url of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(url, { method: "POST", body: query });
      if (!res.ok) continue;
      const data = await res.json();
      return (data.elements || []).filter(
        (e) => e.type === "way" && Array.isArray(e.geometry)
      );
    } catch {
      continue;
    }
  }
  return [];
}

/* ============================================================
   🔵 MULTI-PASS ROUTE BUILDER
============================================================ */

function buildMultiPassRouteFromWays(ways, mode, polygon) {
  if (!ways || !ways.length) return [];

  const graph = buildRoadGraphFromWays(ways);
  const components = getConnectedComponents(graph);
  if (!components.length) return [];

  const center = getPolygonCenter(polygon || []);
  components.sort(
    (a, b) =>
      distanceMeters(a.center, center) - distanceMeters(b.center, center)
  );

  const final = [];
  for (const comp of components) {
    const startId = findClosestNodeInComponent(graph, comp, center);

    let pts = buildRouteForComponent(graph, comp, startId);
    if (!pts.length) continue;

    pts = pts.filter((pt) => {
      if (!polygon || polygon.length < 3) return true;
      if (pointInPolygon(pt, polygon)) return true;

      return distanceMeters(pt, center) < 300;
    });

    if (!pts.length) continue;

    if (final.length) {
      const last = final[final.length - 1];
      const first = pts[0];
      if (distanceMeters(last, first) > 5) {
        final.push(first);
      }
      final.push(...pts.slice(1));
    } else {
      final.push(...pts);
    }
  }

  return final;
}

function getFallbackSpacingForCoverage(mode) {
  switch (mode) {
    case "dense":
      return 300;
    case "sector":
      return 400;
    case "highways":
      return 800;
    case "perimeter":
      return 500;
    default:
      return 500;
  }
}

async function generateRoadRouteForGrid(grid, mode) {
  const polygon = grid.latLngs;
  if (!polygon || polygon.length < 3) return [];

  let query = buildOverpassQueryForGrid(polygon, mode, true);
  let ways = await runOverpass(query);

  if (!ways.length && mode === "highways") {
    query = buildOverpassQueryForGrid(polygon, "dense", true);
    ways = await runOverpass(query);
  }

  if (!ways.length) {
    const expanded = expandPolygon(polygon, 250);
    query = buildOverpassQueryForGrid(expanded, mode, true);
    ways = await runOverpass(query);
  }

  if (!ways.length) {
    const spacing = getFallbackSpacingForCoverage(mode);
    return generateZigZagRoute(grid.latLngs, spacing, "auto");
  }

  return buildMultiPassRouteFromWays(ways, mode, polygon);
}

/* ============================================================
   🔵 MAIN COMPONENT BEGINS HERE — STATE + LOAD LOGIC
============================================================ */

function AutoRouteGeneratorPage() {
  const [grids, setGrids] = useState([]);
  const [loadingGrids, setLoadingGrids] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [selectedMarkets, setSelectedMarkets] = useState([]);
  const [selectedGridIds, setSelectedGridIds] = useState([]);
  const [routePointsByGrid, setRoutePointsByGrid] = useState({});

  const [routeType, setRouteType] = useState("car");
  const [carCoverageMode, setCarCoverageMode] = useState("dense");
  const [zigzagSpacing, setZigzagSpacing] = useState(500);
  const [zigzagDirection, setZigzagDirection] = useState("auto");

  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);

  const [zoomPolygon, setZoomPolygon] = useState(null);

  const [selectedGridInfo, setSelectedGridInfo] = useState(null);
  const [infoCardPos, setInfoCardPos] = useState({ x: 0, y: 0 });
  const [showInfoCard, setShowInfoCard] = useState(false);

  const [marketSearch, setMarketSearch] = useState("");
  const [gridSearch, setGridSearch] = useState("");
  const [marketFilter, setMarketFilter] = useState("");
  const [gridFilter, setGridFilter] = useState("");

  const mapCenter = [39.5, -98.35];
  const mapZoom = 4;

  useEffect(() => {
    async function loadGrids() {
      try {
        setLoadingGrids(true);

        let all = [];
        let from = 0;
        const size = 1000;

        while (true) {
          const { data, error } = await supabase
            .from("grids")
            .select("*")
            .range(from, from + size - 1);

          if (error) throw error;
          if (!data || data.length === 0) break;

          all = all.concat(data);
          if (data.length < size) break;

          from += size;
        }

        const clean = all.map((row) => ({
          id: row.id,
          idStr: String(row.id),
          market: row.market,
          number: row.number,
          gridId: row.grid_id,
          gridCode: row.grid_id,
          population: row.population,
          area: row.area,
          road_meters: row.road_meters,
          frame: row.frame,
          latLngs: geoJsonToLatLngs(row.geometry),
        }));

        setGrids(clean);
      } catch (err) {
        setErrorMsg("Failed to load grids.");
      } finally {
        setLoadingGrids(false);
      }
    }

    loadGrids();
  }, []);

  const markets = useMemo(() => {
    const s = new Set(grids.map((g) => g.market).filter(Boolean));
    return Array.from(s).sort();
  }, [grids]);

  const gridsForSelectedMarkets = useMemo(() => {
    if (!selectedMarkets.length) return [];
    return grids.filter((g) => selectedMarkets.includes(g.market));
  }, [grids, selectedMarkets]);

  const filteredMarketList = useMemo(() => {
    if (!marketFilter.trim()) return markets;
    const q = marketFilter.toLowerCase();
    return markets.filter((m) => m.toLowerCase().includes(q));
  }, [markets, marketFilter]);

  const filteredGridList = useMemo(() => {
    const q = gridFilter.trim().toLowerCase();
    const pool =
      gridsForSelectedMarkets.length > 0 ? gridsForSelectedMarkets : grids;

    if (!q) return pool;
    return pool.filter((g) =>
      `${g.market} ${g.number} ${g.gridCode}`.toLowerCase().includes(q)
    );
  }, [gridsForSelectedMarkets, gridFilter, grids]);
  const routesForMap = useMemo(
    () =>
      selectedGridIds
        .map((idStr) => routePointsByGrid[idStr])
        .filter((pts) => pts && pts.length > 1),
    [selectedGridIds, routePointsByGrid]
  );

  const totalRoutePoints = useMemo(
    () =>
      selectedGridIds.reduce(
        (sum, idStr) => sum + (routePointsByGrid[idStr]?.length || 0),
        0
      ),
    [selectedGridIds, routePointsByGrid]
  );

  function getGridsWithRoutes() {
    return selectedGridIds
      .map((idStr) => ({
        idStr,
        grid: grids.find((g) => g.idStr === idStr),
        pts: routePointsByGrid[idStr],
      }))
      .filter((x) => x.grid && x.pts && x.pts.length > 1);
  }

  /* ---------------------------
     COMMON BUTTON STYLES
  --------------------------- */

  const primaryBtn = {
    width: "100%",
    padding: "10px",
    borderRadius: "999px",
    border: "none",
    background: "linear-gradient(90deg,#16a34a,#22c55e,#10b981)",
    color: "#ffffff",
    fontSize: "0.85rem",
    fontWeight: 600,
    cursor: "pointer",
  };

  const secondaryBtn = {
    padding: "6px 10px",
    borderRadius: "999px",
    border: "none",
    background: "#1f2937",
    color: "#e5e7eb",
    fontSize: "0.78rem",
    cursor: "pointer",
  };

  const smallTagBtn = {
    padding: "4px 8px",
    borderRadius: "999px",
    border: "none",
    background: "#111827",
    color: "#9ca3af",
    fontSize: "0.75rem",
    cursor: "pointer",
  };

  /* ---------------------------
     MARKET & GRID SELECTION
  --------------------------- */

  const toggleMarket = (m) => {
    setSelectedMarkets((prev) => {
      const exists = prev.includes(m);
      const next = exists ? prev.filter((i) => i !== m) : [...prev, m];
      setSelectedGridIds([]);
      setRoutePointsByGrid({});
      setSelectedGridInfo(null);
      setShowInfoCard(false);
      return next;
    });
  };

  const handleSelectAllMarkets = () => {
    setSelectedMarkets(markets);
    setSelectedGridIds([]);
    setRoutePointsByGrid({});
    setSelectedGridInfo(null);
    setShowInfoCard(false);
  };

  const handleUnselectAllMarkets = () => {
    setSelectedMarkets([]);
    setSelectedGridIds([]);
    setRoutePointsByGrid({});
    setSelectedGridInfo(null);
    setShowInfoCard(false);
  };

  const toggleGrid = (idStr) => {
    setSelectedGridIds((prev) => {
      const exists = prev.includes(idStr);
      const next = exists ? prev.filter((i) => i !== idStr) : [...prev, idStr];

      setRoutePointsByGrid((old) => {
        const c = { ...old };
        if (!next.includes(idStr)) delete c[idStr];
        return c;
      });

      return next;
    });
  };

  const handleSelectAllGrids = () => {
    const allIds = filteredGridList.map((g) => g.idStr);
    setSelectedGridIds(allIds);
    setRoutePointsByGrid({});
  };

  const handleUnselectAllGrids = () => {
    setSelectedGridIds([]);
    setRoutePointsByGrid({});
  };

  /* ---------------------------
     ZOOM HELPERS
  --------------------------- */

  const zoomToGrid = (grid) => {
    if (!grid || !grid.latLngs?.length) return;
    const pts = grid.latLngs.filter(
      (p) =>
        Array.isArray(p) &&
        p.length === 2 &&
        !Number.isNaN(p[0]) &&
        !Number.isNaN(p[1])
    );
    if (pts.length < 3) return;

    setSelectedGridIds([grid.idStr]);
    setSelectedGridInfo(grid);
    setShowInfoCard(false);
    // ✅ Do NOT touch zoomPolygon here; grid zoom uses selectedGridInfo only
  };

  const zoomToMarkets = (matchedMarkets) => {
    const visibleGrids = grids.filter(
      (g) => matchedMarkets.includes(g.market) && g.latLngs?.length >= 3
    );

    const points = visibleGrids.flatMap((g) =>
      g.latLngs.filter(
        (p) =>
          Array.isArray(p) &&
          p.length === 2 &&
          !Number.isNaN(p[0]) &&
          !Number.isNaN(p[1])
      )
    );

    if (points.length > 3) {
      setZoomPolygon(points); // ✅ Market zoom uses zoomPolygon
    }
  };

  /* ---------------------------
     SEARCH BUTTON HANDLERS
  --------------------------- */

  const handleMarketSearchClick = () => {
    const q = marketSearch.trim().toLowerCase();
    setMarketFilter(q);

    if (!q) return;

    const matched = markets.filter((m) =>
      m.toLowerCase().includes(q)
    );

    if (!matched.length) return;

    setSelectedMarkets(matched);
    setSelectedGridIds([]);
    setRoutePointsByGrid({});
    setSelectedGridInfo(null);
    setShowInfoCard(false);

    zoomToMarkets(matched);
  };

  const handleGridSearchClick = () => {
    const q = gridSearch.trim().toLowerCase();
    setGridFilter(q);

    if (!q) return;

    const pool =
      gridsForSelectedMarkets.length > 0 ? gridsForSelectedMarkets : grids;

    const matches = pool.filter((g) =>
      `${g.market} ${g.number} ${g.gridCode}`.toLowerCase().includes(q)
    );

    if (!matches.length) return;

    const first = matches[0];
    zoomToGrid(first);
  };

  /* ---------------------------
     CLEAR / ROUTE TYPE
  --------------------------- */

  const handleClearRoute = () => {
    setRoutePointsByGrid({});
    setSuccessMsg("");
    setErrorMsg("");
  };

  const handleRouteTypeChange = (t) => {
    setRouteType(t);
    setRoutePointsByGrid({});
    setSuccessMsg("");
    setErrorMsg("");
    setSelectedGridInfo(null);
    setShowInfoCard(false);

    if (t === "car" || t === "bike") {
      setCarCoverageMode("dense");
    } else {
      setZigzagSpacing(500);
      setZigzagDirection("auto");
    }
  };

  /* ---------------------------
     GENERATE ROUTES
  --------------------------- */

  const handleGenerateRoutes = async () => {
    try {
      if (!selectedGridIds.length) {
        setErrorMsg("Please select at least one grid.");
        return;
      }

      setGenerating(true);
      setErrorMsg("");
      setSuccessMsg("");

      const newRoutes = {};

      for (const idStr of selectedGridIds) {
        const grid = grids.find((g) => g.idStr === idStr);
        if (!grid || !grid.latLngs?.length) continue;

        let points = [];

        if (routeType === "boat" || routeType === "drone") {
          points = generateZigZagRoute(
            grid.latLngs,
            zigzagSpacing,
            zigzagDirection
          );
        } else {
          const roadRoute = await generateRoadRouteForGrid(
            grid,
            carCoverageMode
          );
          if (roadRoute && roadRoute.length > 1) {
            points = roadRoute;
          } else {
            const spacing = getFallbackSpacingForCoverage(carCoverageMode);
            points = generateZigZagRoute(grid.latLngs, spacing, "auto");
          }
        }

        if (points && points.length > 1) {
          newRoutes[idStr] = points;
        }
      }

      setRoutePointsByGrid(newRoutes);
      setSuccessMsg("Routes generated successfully.");

      const zipBlob = await buildRoutesZip();
      if (zipBlob) {
        const ts = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15);
        downloadBlobFile(`OOOTech_Routes_${ts}.zip`, zipBlob);
      }
    } catch (err) {
      console.error(err);
      setErrorMsg("Error generating routes.");
    } finally {
      setGenerating(false);
    }
  };

  /* ---------------------------
     BUILD ROUTES ZIP
  --------------------------- */

  async function buildRoutesZip() {
    const items = getGridsWithRoutes();
    if (!items.length) return null;

    const zip = new JSZip();

    for (const { grid, pts } of items) {
      const market = sanitizeForFilename(grid.market);
      const number = sanitizeForFilename(grid.number);
      const gridId = sanitizeForFilename(grid.gridId);
      const base = `${market}_${number}_${gridId}`;

      zip.file(`${base}.kml`, buildKmlString(grid.latLngs, pts, base));
      zip.file(`${base}.html`, buildHtmlString(grid.latLngs, pts, base));
    }

    return await zip.generateAsync({ type: "blob" });
  }

  /* ---------------------------
     SAVE ROUTES TO SUPABASE
  --------------------------- */

  const handleSaveRoutes = async () => {
    const items = getGridsWithRoutes();
    if (!items.length) {
      setErrorMsg("No routes to save.");
      return;
    }

    try {
      setSaving(true);

      for (const { grid, pts } of items) {
        const { data: insert, error } = await supabase
          .from("routes")
          .insert([
            {
              grid_id: grid.id,
              name: `${routeType.toUpperCase()} - ${grid.market} - ${
                grid.gridCode
              }`,
              route_type: routeType,
              options: {
                routeType,
                carCoverageMode,
                zigzagSpacing,
                zigzagDirection,
              },
            },
          ])
          .select("id")
          .single();

        if (error) throw error;

        const routeId = insert.id;
        const payload = pts.map(([lat, lng], idx) => ({
          route_id: routeId,
          seq: idx,
          lat,
          lng,
        }));

        const { error: pErr } = await supabase
          .from("route_points")
          .insert(payload);

        if (pErr) throw pErr;
      }

      setSuccessMsg("Routes saved successfully.");
    } catch (err) {
      console.error(err);
      setErrorMsg("Failed to save routes.");
    } finally {
      setSaving(false);
    }
  };

  /* ---------------------------
     UI SUBCOMPONENTS
  --------------------------- */

  function GridInfoCard({ grid, pos, onClose }) {
    if (!grid) return null;
    return (
      <div
        style={{
          position: "absolute",
          top: pos.y,
          left: pos.x,
          background: "#020617",
          color: "#f9fafb",
          padding: "12px",
          borderRadius: "10px",
          border: "1px solid #22c55e",
          zIndex: 9999,
          width: "260px",
          boxShadow: "0 10px 25px rgba(0,0,0,0.45)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <h3 style={{ margin: 0, fontSize: "0.95rem" }}>Grid Info</h3>
          <button
            onClick={onClose}
            style={{
              background: "transparent",
              color: "#9ca3af",
              border: "none",
              fontSize: "1rem",
              cursor: "pointer",
            }}
          >
            ✖
          </button>
        </div>

        <div style={{ fontSize: "0.8rem", marginTop: "6px", lineHeight: 1.4 }}>
          <strong>Market:</strong> {grid.market} <br />
          <strong>Number:</strong> {grid.number} <br />
          <strong>Grid ID:</strong> {grid.gridCode} <br />
          <strong>Area:</strong> {grid.area} <br />
          <strong>Population:</strong> {grid.population} <br />
          <strong>Frame:</strong> {grid.frame} <br />
        </div>
      </div>
    );
  }

  function LeftPanel() {
    return (
      <div
        style={{
          width: "360px",
          background:
            "radial-gradient(circle at top, #020617 0, #020617 35%, #020617 60%, #030712 100%)",
          color: "#f3f4f6",
          padding: "18px 18px 22px",
          overflowY: "auto",
          borderRight: "1px solid #111827",
        }}
      >
        <h2
          style={{
            fontSize: "1.15rem",
            marginBottom: "4px",
            fontWeight: 600,
          }}
        >
          Auto Route Generator
        </h2>
        <div
          style={{
            fontSize: "0.72rem",
            color: "#9ca3af",
            marginBottom: "14px",
          }}
        >
          Generate optimized drive-test routes for any market & grid set.
        </div>

        {errorMsg && (
          <div
            style={{
              background: "#7f1d1d",
              color: "#fecaca",
              padding: "10px",
              borderRadius: "8px",
              marginBottom: "10px",
              fontSize: "0.8rem",
            }}
          >
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div
            style={{
              background: "#064e3b",
              color: "#a7f3d0",
              padding: "10px",
              borderRadius: "8px",
              marginBottom: "10px",
              fontSize: "0.8rem",
            }}
          >
            {successMsg}
          </div>
        )}

        <div
          style={{
            fontSize: "0.8rem",
            marginBottom: "12px",
            color: "#9ca3af",
          }}
        >
          {loadingGrids ? (
            <>Loading grids…</>
          ) : (
            <>
              Loaded grids: <b>{grids.length}</b>
              <br />
              Selected grids: <b>{selectedGridIds.length}</b>
              <br />
              Route points: <b>{totalRoutePoints}</b>
            </>
          )}
        </div>

        {/* MARKETS */}
        <div
          style={{
            marginBottom: "18px",
            padding: "10px 10px 12px",
            borderRadius: "10px",
            background: "#020617",
            boxShadow: "0 0 0 1px #111827",
          }}
        >
          <div
            style={{
              fontSize: "0.8rem",
              marginBottom: "6px",
              fontWeight: 500,
            }}
          >
            Markets
          </div>

          <div style={{ display: "flex", marginBottom: "6px", gap: "6px" }}>
            <input
              type="text"
              placeholder="Search market"
              value={marketSearch}
              onChange={(e) => setMarketSearch(e.target.value)}
              style={{
                flex: 1,
                padding: "6px 8px",
                borderRadius: "999px",
                background: "#020617",
                border: "1px solid #1f2937",
                color: "#e5e7eb",
                fontSize: "0.78rem",
              }}
            />
            <button
              onClick={handleMarketSearchClick}
              style={{ ...secondaryBtn, whiteSpace: "nowrap" }}
            >
              Search
            </button>
          </div>

          <div
            style={{
              marginBottom: "6px",
              display: "flex",
              gap: "6px",
              flexWrap: "wrap",
            }}
          >
            <button onClick={handleSelectAllMarkets} style={smallTagBtn}>
              Select All
            </button>
            <button onClick={handleUnselectAllMarkets} style={smallTagBtn}>
              Unselect
            </button>
          </div>

          <div
            style={{
              maxHeight: "120px",
              overflowY: "auto",
              padding: "6px",
              background: "#020617",
              borderRadius: "8px",
              border: "1px solid #1f2937",
            }}
          >
            {filteredMarketList.map((m) => {
              const checked = selectedMarkets.includes(m);
              return (
                <label
                  key={m}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    fontSize: "0.78rem",
                    marginBottom: "4px",
                    padding: "2px 4px",
                    borderRadius: "6px",
                    background: checked ? "rgba(34,197,94,0.12)" : "transparent",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleMarket(m)}
                    style={{ marginRight: "6px" }}
                  />
                  {m}
                </label>
              );
            })}
          </div>
        </div>

        {/* GRIDS */}
        <div
          style={{
            marginBottom: "18px",
            padding: "10px 10px 12px",
            borderRadius: "10px",
            background: "#020617",
            boxShadow: "0 0 0 1px #111827",
          }}
        >
          <div
            style={{
              fontSize: "0.8rem",
              marginBottom: "6px",
              fontWeight: 500,
            }}
          >
            Grids
          </div>

          <div style={{ display: "flex", marginBottom: "6px", gap: "6px" }}>
            <input
              type="text"
              placeholder="Search grid"
              value={gridSearch}
              onChange={(e) => setGridSearch(e.target.value)}
              style={{
                flex: 1,
                padding: "6px 8px",
                borderRadius: "999px",
                background: "#020617",
                border: "1px solid #1f2937",
                color: "#e5e7eb",
                fontSize: "0.78rem",
              }}
            />
            <button
              onClick={handleGridSearchClick}
              style={{ ...secondaryBtn, whiteSpace: "nowrap" }}
            >
              Search
            </button>
          </div>

          <div
            style={{
              marginBottom: "6px",
              display: "flex",
              gap: "6px",
              flexWrap: "wrap",
            }}
          >
            <button onClick={handleSelectAllGrids} style={smallTagBtn}>
              Select All
            </button>
            <button onClick={handleUnselectAllGrids} style={smallTagBtn}>
              Unselect
            </button>
          </div>

          <div
            style={{
              maxHeight: "200px",
              overflowY: "auto",
              padding: "6px",
              background: "#020617",
              borderRadius: "8px",
              border: "1px solid #1f2937",
            }}
          >
            {filteredGridList.map((g) => {
              const selected = selectedGridIds.includes(g.idStr);
              return (
                <div
                  key={g.idStr}
                  onClick={(e) => {
                    if (e.target.type !== "checkbox") {
                      zoomToGrid(g);
                    }
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    padding: "2px 4px",
                    cursor: "pointer",
                    borderRadius: "6px",
                    fontSize: "0.78rem",
                    background: selected
                      ? "linear-gradient(90deg,rgba(34,197,94,0.22),rgba(45,212,191,0.18))"
                      : "transparent",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => toggleGrid(g.idStr)}
                    style={{ marginRight: "6px" }}
                  />
                  {g.market} — {g.number} — {g.gridCode}
                </div>
              );
            })}
          </div>
        </div>

        {/* ROUTE OPTIONS */}
        <div
          style={{
            marginBottom: "18px",
            padding: "10px 10px 12px",
            borderRadius: "10px",
            background: "#020617",
            boxShadow: "0 0 0 1px #111827",
          }}
        >
          <div
            style={{
              fontSize: "0.8rem",
              marginBottom: "6px",
              fontWeight: 500,
            }}
          >
            Route Type
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              gap: "6px",
              marginBottom: "8px",
            }}
          >
            {["car", "bike", "boat", "drone"].map((t) => {
              const active = routeType === t;
              return (
                <button
                  key={t}
                  onClick={() => handleRouteTypeChange(t)}
                  style={{
                    padding: "6px 0",
                    borderRadius: "999px",
                    border: "none",
                    fontSize: "0.75rem",
                    fontWeight: 500,
                    cursor: "pointer",
                    background: active
                      ? "linear-gradient(90deg,#16a34a,#22c55e,#10b981)"
                      : "#020617",
                    color: active ? "#ffffff" : "#9ca3af",
                    boxShadow: active ? "0 0 0 1px #22c55e" : "0 0 0 1px #1f2937",
                  }}
                >
                  {t.toUpperCase()}
                </button>
              );
            })}
          </div>

          {(routeType === "car" || routeType === "bike") && (
            <div style={{ marginTop: "6px" }}>
              <div
                style={{
                  fontSize: "0.78rem",
                  marginBottom: "4px",
                  fontWeight: 500,
                }}
              >
                Road Coverage Mode
              </div>

              {[
                { key: "dense", label: "Dense (all main roads)" },
                {
                  key: "sector",
                  label: "Sector-ish (primary/secondary/tertiary)",
                },
                { key: "highways", label: "Highways only" },
                { key: "perimeter", label: "Perimeter roads" },
              ].map((opt) => (
                <label
                  key={opt.key}
                  style={{ display: "block", fontSize: "0.78rem" }}
                >
                  <input
                    type="radio"
                    name="cov"
                    checked={carCoverageMode === opt.key}
                    onChange={() => setCarCoverageMode(opt.key)}
                    style={{ marginRight: "6px" }}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          )}

          {(routeType === "boat" || routeType === "drone") && (
            <div style={{ marginTop: "6px" }}>
              <div
                style={{
                  fontSize: "0.78rem",
                  marginBottom: "4px",
                  fontWeight: 500,
                }}
              >
                ZigZag Settings
              </div>

              <label
                style={{
                  display: "block",
                  fontSize: "0.78rem",
                  marginBottom: "4px",
                }}
              >
                Spacing:
                <select
                  value={zigzagSpacing}
                  onChange={(e) => setZigzagSpacing(Number(e.target.value))}
                  style={{
                    marginLeft: "6px",
                    padding: "4px 8px",
                    borderRadius: "999px",
                    background: "#020617",
                    border: "1px solid #1f2937",
                    color: "#e5e7eb",
                    fontSize: "0.78rem",
                  }}
                >
                  <option value={500}>500 m</option>
                  <option value={750}>750 m</option>
                  <option value={950}>950 m</option>
                </select>
              </label>

              <label
                style={{
                  display: "block",
                  fontSize: "0.78rem",
                  marginBottom: "4px",
                }}
              >
                Direction:
                <select
                  value={zigzagDirection}
                  onChange={(e) => setZigzagDirection(e.target.value)}
                  style={{
                    marginLeft: "6px",
                    padding: "4px 8px",
                    borderRadius: "999px",
                    background: "#020617",
                    border: "1px solid #1f2937",
                    color: "#e5e7eb",
                    fontSize: "0.78rem",
                  }}
                >
                  <option value="auto">Auto</option>
                  <option value="horizontal">Horizontal</option>
                  <option value="vertical">Vertical</option>
                </select>
              </label>
            </div>
          )}
        </div>

        {/* ACTION BUTTONS */}
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <button
            onClick={handleGenerateRoutes}
            disabled={generating}
            style={{
              ...primaryBtn,
              opacity: generating ? 0.7 : 1,
            }}
          >
            {generating ? "Generating…" : "Generate Routes"}
          </button>

          <button
            onClick={handleSaveRoutes}
            disabled={saving}
            style={{
              ...primaryBtn,
              background: "linear-gradient(90deg,#0ea5e9,#22c55e,#14b8a6)",
              opacity: saving ? 0.7 : 1,
            }}
          >
            {saving ? "Saving…" : "Save Routes"}
          </button>

          <button
            onClick={handleClearRoute}
            style={{
              ...primaryBtn,
              background: "#111827",
              color: "#e5e7eb",
              boxShadow: "0 0 0 1px #374151 inset",
            }}
          >
            Clear Routes
          </button>

          <button
            onClick={async () => {
              const zip = await buildRoutesZip();
              if (zip) {
                const ts = new Date()
                  .toISOString()
                  .replace(/[-:]/g, "")
                  .slice(0, 15);
                downloadBlobFile(`OOOTech_Routes_${ts}.zip`, zip);
              }
            }}
            style={{
              ...primaryBtn,
              background: "linear-gradient(90deg,#7c3aed,#22c55e,#0ea5e9)",
            }}
          >
            Download ZIP (All)
          </button>
        </div>
      </div>
    );
  }

  function RightPanel() {
    const [mapInstance, setMapInstance] = useState(null);

    // MARKET ZOOM (when zoomPolygon is set)
    useEffect(() => {
      if (!mapInstance) return;
      if (!zoomPolygon || zoomPolygon.length < 3) return;

      const pts = zoomPolygon.map(([lat, lng]) => L.latLng(lat, lng));
      const bounds = L.latLngBounds(pts);

      mapInstance.fitBounds(bounds, {
        padding: [40, 40],
        maxZoom: 11, // Market-level zoom
        animate: true,
      });
    }, [zoomPolygon, mapInstance]);

    // GRID ZOOM (deeper zoom when a grid is selected)
    useEffect(() => {
      if (!mapInstance) return;
      if (!selectedGridInfo || !selectedGridInfo.latLngs) return;

      const pts = selectedGridInfo.latLngs.map(([lat, lng]) =>
        L.latLng(lat, lng)
      );
      const bounds = L.latLngBounds(pts);

      mapInstance.fitBounds(bounds, {
        padding: [40, 40],
        maxZoom: 16, // Grid-level zoom
        animate: true,
      });
    }, [selectedGridInfo, mapInstance]);

    return (
      <div style={{ flex: 1, position: "relative" }}>
        <UnifiedMap
          center={mapCenter}
          zoom={mapZoom}
          onMapReady={(map) => setMapInstance(map)}
        >
          {/* GRID POLYGONS */}
          {gridsForSelectedMarkets.map((g) => {
            const selected = selectedGridIds.includes(g.idStr);
            return (
              <Polygon
                key={g.idStr}
                positions={g.latLngs}
                pathOptions={{
                  color: selected ? "#22c55e" : "#1e40af",
                  weight: selected ? 3 : 1.5,
                  fillColor: selected ? "#22c55e" : "#93c5fd",
                  fillOpacity: selected ? 0.45 : 0.25,
                }}
                eventHandlers={{
                  click: (e) => {
                    zoomToGrid(g);
                    const ev = e.originalEvent;
                    if (ev) {
                      setInfoCardPos({
                        x: ev.clientX,
                        y: ev.clientY,
                      });
                      setSelectedGridInfo(g);
                      setShowInfoCard(true);
                    }
                  },
                }}
              />
            );
          })}

          {/* ROUTES */}
          {routesForMap.map((pts, idx) => (
            <Polyline
              key={`r-${idx}`}
              positions={pts}
              pathOptions={{ color: "#ff0000", weight: 3 }}
            />
          ))}
        </UnifiedMap>

        {showInfoCard && selectedGridInfo && (
          <GridInfoCard
            grid={selectedGridInfo}
            pos={infoCardPos}
            onClose={() => {
              setShowInfoCard(false);
              setSelectedGridInfo(null);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", height: "100vh", width: "100%" }}>
      <LeftPanel />
      <RightPanel />
    </div>
  );
}

export default AutoRouteGeneratorPage;
