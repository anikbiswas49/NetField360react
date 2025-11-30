import React, { useEffect, useMemo, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Polygon,
  Polyline,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import JSZip from "jszip";
import supabase from "../supabaseClient";

/* ----------------------------------------------
   BASIC GEO HELPERS
---------------------------------------------- */

// Convert PostGIS GeoJSON to [lat, lng] array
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

// Ray-casting point-in-polygon test
function pointInPolygon(point, polygon) {
  const [lat, lng] = point;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [latI, lngI] = polygon[i];
    const [latJ, lngJ] = polygon[j];
    const intersect =
      lngI > lng !== lngJ > lng &&
      lat < ((latJ - latI) * (lng - lngI)) / (lngJ - lngI + 1e-10) + latI;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Bounds from [lat,lng] array
function getBoundsFromLatLngs(latLngs) {
  return L.latLngBounds(latLngs.map(([lat, lng]) => [lat, lng]));
}

/* ----------------------------------------------
   ZIGZAG GENERATOR (Boat / Drone / Fallback)
---------------------------------------------- */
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
  let index = 0;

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
        if (index % 2 === 1) row.reverse();
        stripes.push(row);
        index++;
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
        if (index % 2 === 1) col.reverse();
        stripes.push(col);
        index++;
      }
    }
  }

  const result = [];
  stripes.forEach((s, idx) => {
    if (idx > 0) {
      const last = result[result.length - 1];
      const first = s[0];
      if (last && (last[0] !== first[0] || last[1] !== first[1])) {
        result.push(first);
      }
    }
    result.push(...s);
  });

  return result;
}

/* ----------------------------------------------
   KML / HTML / ZIP HELPERS
---------------------------------------------- */
function sanitizeForFilename(text) {
  if (!text) return "";
  return String(text)
    .trim()
    .replace(/[\/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, "_");
}

function buildKmlString(gridLatLngs, routePoints, name) {
  const polygonCoords = (gridLatLngs || [])
    .map(([lat, lng]) => `${lng},${lat},0`)
    .join(" ");
  const routeCoords = (routePoints || [])
    .map(([lat, lng]) => `${lng},${lat},0`)
    .join(" ");

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2">
<Document>
  <name>${name}</name>
  <Style id="GridStyle">
    <IconStyle><scale>0.8</scale></IconStyle>
    <LabelStyle><scale>0</scale></LabelStyle>
    <LineStyle>
      <color>ff8b2b0b</color>
      <width>1.5</width>
      <gx:labelVisibility>1</gx:labelVisibility>
    </LineStyle>
    <PolyStyle><color>66ffb6ff</color></PolyStyle>
  </Style>
  <Style id="RouteStyle">
    <LineStyle>
      <color>ff0000ff</color>
      <width>2.5</width>
    </LineStyle>
  </Style>
  <Placemark>
    <name>Grid</name>
    <styleUrl>#GridStyle</styleUrl>
    <Polygon>
      <outerBoundaryIs>
        <LinearRing><coordinates>${polygonCoords}</coordinates></LinearRing>
      </outerBoundaryIs>
    </Polygon>
  </Placemark>
  <Placemark>
    <name>Route</name>
    <styleUrl>#RouteStyle</styleUrl>
    <LineString>
      <tessellate>1</tessellate>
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
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link
    rel="stylesheet"
    href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
    crossorigin=""
  />
  <style>
    html, body { height: 100%; margin: 0; padding: 0; }
    #map { width: 100%; height: 100%; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" crossorigin=""></script>
  <script>
    var grid = ${gridJson};
    var route = ${routeJson};
    var map = L.map("map");
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors"
    }).addTo(map);
    var gridLayer = null;
    if (grid && grid.length > 2) {
      gridLayer = L.polygon(grid, {
        color: "#1d4ed8",
        weight: 2,
        fillColor: "#60a5fa",
        fillOpacity: 0.35
      }).addTo(map);
    }
    var routeLayer = null;
    if (route && route.length > 1) {
      routeLayer = L.polyline(route, { weight: 3 }).addTo(map);
    }
    var bounds = null;
    if (gridLayer) bounds = gridLayer.getBounds();
    if (routeLayer) {
      if (bounds) bounds.extend(routeLayer.getBounds());
      else bounds = routeLayer.getBounds();
    }
    if (bounds) map.fitBounds(bounds, { padding: [20, 20] });
    else map.setView([0,0], 2);
  </script>
</body>
</html>`;
}

function downloadBlobFile(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ----------------------------------------------
   DISTANCE HELPERS
---------------------------------------------- */
function distanceMeters(a, b) {
  const [lat1, lng1] = a;
  const [lat2, lng2] = b;
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const s1 =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(s1), Math.sqrt(1 - s1));
  return R * c;
}

function wayLengthMeters(coords) {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = [coords[i - 1].lat, coords[i - 1].lon];
    const b = [coords[i].lat, coords[i].lon];
    total += distanceMeters(a, b);
  }
  return total;
}

/* ----------------------------------------------
   ADVANCED ROAD GRAPH HELPERS (Multi-Pass)
---------------------------------------------- */

// Polygon centroid
function getPolygonCenter(polygon) {
  if (!polygon || !polygon.length) return [0, 0];
  let sumLat = 0;
  let sumLng = 0;
  polygon.forEach(([lat, lng]) => {
    sumLat += lat;
    sumLng += lng;
  });
  return [sumLat / polygon.length, sumLng / polygon.length];
}

// Node key with 6-decimal precision
function nodeKey(lat, lng) {
  return `${lat.toFixed(6)},${lng.toFixed(6)}`;
}

// Build undirected graph from Overpass ways
function buildRoadGraphFromWays(ways) {
  const nodes = {}; // id -> {lat,lng}
  const adj = {};   // id -> [{to, length, key}]
  const MIN_SEG_LEN_M = 5;

  for (const w of ways) {
    const geom = w.geometry;
    if (!Array.isArray(geom) || geom.length < 2) continue;

    for (let i = 1; i < geom.length; i++) {
      const a = geom[i - 1];
      const b = geom[i];

      const len = distanceMeters([a.lat, a.lon], [b.lat, b.lon]);
      if (len < MIN_SEG_LEN_M) continue;

      const idA = nodeKey(a.lat, a.lon);
      const idB = nodeKey(b.lat, b.lon);

      if (!nodes[idA]) nodes[idA] = { lat: a.lat, lng: a.lon };
      if (!nodes[idB]) nodes[idB] = { lat: b.lat, lng: b.lon };

      if (!adj[idA]) adj[idA] = [];
      if (!adj[idB]) adj[idB] = [];

      const edgeKey = idA < idB ? `${idA}|${idB}` : `${idB}|${idA}`;

      adj[idA].push({ to: idB, length: len, key: edgeKey });
      adj[idB].push({ to: idA, length: len, key: edgeKey });
    }
  }

  return { nodes, adj };
}

// Connected components of the graph
function getConnectedComponents(graph) {
  const { nodes, adj } = graph;
  const visited = new Set();
  const components = [];

  for (const id of Object.keys(nodes)) {
    if (visited.has(id)) continue;

    const queue = [id];
    const compNodes = [];
    visited.add(id);

    while (queue.length) {
      const cur = queue.shift();
      compNodes.push(cur);
      const neighbors = adj[cur] || [];
      for (const nb of neighbors) {
        if (!visited.has(nb.to)) {
          visited.add(nb.to);
          queue.push(nb.to);
        }
      }
    }

    let sumLat = 0;
    let sumLng = 0;
    compNodes.forEach((nid) => {
      const { lat, lng } = nodes[nid];
      sumLat += lat;
      sumLng += lng;
    });
    const center = [sumLat / compNodes.length, sumLng / compNodes.length];
    components.push({ nodes: compNodes, center });
  }

  return components;
}

// Closest node in a component to a target point
function findClosestNodeInComponent(graph, component, target) {
  const { nodes } = graph;
  const [tLat, tLng] = target;

  let bestId = component.nodes[0];
  let bestDist = Infinity;

  for (const id of component.nodes) {
    const n = nodes[id];
    const d = distanceMeters([n.lat, n.lng], [tLat, tLng]);
    if (d < bestDist) {
      bestDist = d;
      bestId = id;
    }
  }
  return bestId;
}

// DFS edge-sweeper for one component
function buildRouteForComponent(graph, component, startNodeId) {
  const { nodes, adj } = graph;
  const visitedEdges = new Set();
  const routeNodeIds = [];

  function dfs(nodeId) {
    const neighbors = (adj[nodeId] || []).slice();
    neighbors.sort((a, b) => a.length - b.length);

    for (const edge of neighbors) {
      const edgeKey = edge.key;
      if (visitedEdges.has(edgeKey)) continue;
      visitedEdges.add(edgeKey);

      if (
        routeNodeIds.length === 0 ||
        routeNodeIds[routeNodeIds.length - 1] !== nodeId
      ) {
        routeNodeIds.push(nodeId);
      }

      dfs(edge.to);

      routeNodeIds.push(nodeId);
    }
  }

  dfs(startNodeId);

  const coords = [];
  let lastLat = null;
  let lastLng = null;

  for (const id of routeNodeIds) {
    const n = nodes[id];
    if (!n) continue;
    if (n.lat === lastLat && n.lng === lastLng) continue;
    coords.push([n.lat, n.lng]);
    lastLat = n.lat;
    lastLng = n.lng;
  }

  return coords;
}

/* ----------------------------------------------
   HIGHWAY FILTERS + POLYGON EXPANSION
---------------------------------------------- */
function getHighwayFilterForCoverage(coverageMode) {
  switch (coverageMode) {
    case "dense":
      return (
        '["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified)$"]' +
        '["highway"!="service"]["highway"!="track"]["highway"!="path"]["highway"!="footway"]["highway"!="cycleway"]'
      );
    case "sector":
      return (
        '["highway"~"^(primary|secondary|tertiary)$"]' +
        '["highway"!="service"]["highway"!="track"]["highway"!="path"]["highway"!="footway"]["highway"!="cycleway"]'
      );
    case "highways":
      return (
        '["highway"~"^(motorway|trunk|primary)$"]' +
        '["highway"!="service"]["highway"!="track"]["highway"!="path"]["highway"!="footway"]["highway"!="cycleway"]'
      );
    case "perimeter":
      return (
        '["highway"~"^(primary|secondary|tertiary|residential|unclassified)$"]' +
        '["highway"!="service"]["highway"!="track"]["highway"!="path"]["highway"!="footway"]["highway"!="cycleway"]'
      );
    default:
      return (
        '["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified)$"]' +
        '["highway"!="service"]["highway"!="track"]["highway"!="path"]["highway"!="footway"]["highway"!="cycleway"]'
      );
  }
}

function closePolygonIfNeeded(latlngs) {
  if (!latlngs || latlngs.length < 3) return latlngs || [];
  const first = latlngs[0];
  const last = latlngs[latlngs.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) return latlngs;
  return [...latlngs, first];
}

function expandPolygon(latlngs, meters = 250) {
  if (!latlngs || latlngs.length < 3) return latlngs || [];
  const R = 6378137;
  const expanded = latlngs.map(([lat, lng]) => {
    const dLat = (meters / R) * (180 / Math.PI);
    const dLng =
      (meters / (R * Math.cos((lat * Math.PI) / 180))) * (180 / Math.PI);
    return [lat + dLat, lng + dLng];
  });
  return closePolygonIfNeeded(expanded);
}

/* ----------------------------------------------
   OVERPASS QUERY + AUTO-ROTATE ENDPOINTS
---------------------------------------------- */
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
];

function buildOverpassQueryForGrid(polygon, coverageMode, addIntersection) {
  if (!polygon || polygon.length < 3) return null;

  const poly = closePolygonIfNeeded(polygon);
  const polyString = poly.map(([lat, lng]) => `${lat} ${lng}`).join(" ");
  const filter = getHighwayFilterForCoverage(coverageMode);

  const insidePart = `way${filter}(poly:"${polyString}");`;
  const aroundPart = addIntersection
    ? `way${filter}(around:30)(poly:"${polyString}");`
    : "";

  return `
    [out:json][timeout:25];
    (
      ${insidePart}
      ${aroundPart}
    );
    out geom;
  `;
}

async function runOverpass(query) {
  if (!query) return [];
  for (const url of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        body: query,
      });
      if (!res.ok) {
        console.warn("Overpass error", url, res.status, res.statusText);
        continue;
      }
      const data = await res.json();
      const ways = (data.elements || []).filter(
        (e) => e.type === "way" && Array.isArray(e.geometry)
      );
      return ways;
    } catch (err) {
      console.warn("Overpass fetch failed for", url, err);
      continue;
    }
  }
  console.error("All Overpass endpoints failed.");
  return [];
}

/* ----------------------------------------------
   MULTI-PASS ROAD ROUTE BUILDER
---------------------------------------------- */
function buildMultiPassRouteFromWays(ways, coverageMode, polygon) {
  if (!ways || !ways.length) return [];

  const graph = buildRoadGraphFromWays(ways);
  const { nodes } = graph;
  const nodeIds = Object.keys(nodes);
  if (!nodeIds.length) return [];

  const components = getConnectedComponents(graph);
  if (!components.length) return [];

  const polyCenter = getPolygonCenter(polygon || []);

  // sort components by closeness to center
  components.sort((a, b) => {
    const da = distanceMeters(a.center, polyCenter);
    const db = distanceMeters(b.center, polyCenter);
    return da - db;
  });

  const globalRoute = [];

  for (let i = 0; i < components.length; i++) {
    const comp = components[i];
    const startNodeId = findClosestNodeInComponent(graph, comp, polyCenter);
    const compRoute = buildRouteForComponent(graph, comp, startNodeId);
    if (!compRoute.length) continue;

    const filteredCompRoute = compRoute.filter((pt) => {
      if (!polygon || polygon.length < 3) return true;
      if (pointInPolygon(pt, polygon)) return true;
      const [lat, lng] = pt;
      const [cLat, cLng] = polyCenter;
      return distanceMeters([lat, lng], [cLat, cLng]) < 300;
    });

    if (!filteredCompRoute.length) continue;

    if (globalRoute.length) {
      const last = globalRoute[globalRoute.length - 1];
      const first = filteredCompRoute[0];
      if (distanceMeters(last, first) > 5) {
        globalRoute.push(first);
      }
      globalRoute.push(...filteredCompRoute.slice(1));
    } else {
      globalRoute.push(...filteredCompRoute);
    }
  }

  return globalRoute;
}

/* ----------------------------------------------
   FALLBACK SPACING + GRID ROUTE WRAPPER
---------------------------------------------- */
function getFallbackSpacingForCoverage(coverageMode) {
  switch (coverageMode) {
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

async function generateRoadRouteForGrid(grid, coverageMode) {
  const polygon = grid.latLngs;
  if (!polygon || polygon.length < 3) return [];

  // 1) Try original polygon
  let query = buildOverpassQueryForGrid(polygon, coverageMode, true);
  let ways = await runOverpass(query);
  console.log(
    "Overpass ways (original poly):",
    ways.length,
    "mode:",
    coverageMode
  );

  // 2) For highways mode, fall back to dense if no roads
  if (coverageMode === "highways" && ways.length === 0) {
    console.log("No highways in grid, falling back to dense.");
    query = buildOverpassQueryForGrid(polygon, "dense", true);
    ways = await runOverpass(query);
  }

  // 3) If still nothing, expand polygon and retry
  if (!ways.length) {
    const expanded = expandPolygon(polygon, 250);
    console.log("Retry Overpass with expanded polygon…");
    query = buildOverpassQueryForGrid(expanded, coverageMode, true);
    ways = await runOverpass(query);
  }

  if (!ways.length) {
    console.log("No roads found by Overpass, fallback to zigzag.");
    return [];
  }

  return buildMultiPassRouteFromWays(ways, coverageMode, polygon);
}

/* ----------------------------------------------
   MAP HELPERS (fit + zoom with FIXED bounds)
---------------------------------------------- */
function FitToGrids({ polygons }) {
  const map = useMap();
  useEffect(() => {
    if (!polygons || !polygons.length) return;
    const pts = polygons.flat();
    if (!pts.length) return;

    const bounds = L.latLngBounds(
      pts.map(([lat, lng]) => L.latLng(lat, lng))
    );
    map.whenReady(() => {
      map.fitBounds(bounds, { padding: [20, 20] });
    });
  }, [polygons, map]);
  return null;
}

function ZoomToGrid({ target, onDone }) {
  const map = useMap();
  useEffect(() => {
    if (!target || !target.length) return;
    const clean = target.filter(
      (p) =>
        Array.isArray(p) &&
        p.length === 2 &&
        !Number.isNaN(p[0]) &&
        !Number.isNaN(p[1])
    );
    if (clean.length < 3) return;

    const bounds = L.latLngBounds(
      clean.map(([lat, lng]) => L.latLng(lat, lng))
    );

    map.whenReady(() => {
      map.fitBounds(bounds, { padding: [40, 40] });
      if (onDone) onDone();
    });
  }, [target, map, onDone]);
  return null;
}
/*--------------------------------------------------------------------------------------------------------------------------------------------------------------------
Chunk2
---------------------------------------------------------------------------------------------------------------------------------------------------------------------*/


/* ----------------------------------------------
   MAIN COMPONENT
---------------------------------------------- */
function AutoRouteGeneratorPage() {
  const [zoomingToGrid, setZoomingToGrid] = useState(false);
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

  const [marketSearch, setMarketSearch] = useState("");
  const [gridSearch, setGridSearch] = useState("");

  const [zoomTargetLatLngs, setZoomTargetLatLngs] = useState(null);
  const [selectedGridInfo, setSelectedGridInfo] = useState(null);

  const [infoCardPos, setInfoCardPos] = useState({ x: 0, y: 0 });
  const [showInfoCard, setShowInfoCard] = useState(false);

  const mapCenter = useMemo(() => [39.5, -98.35], []);
  const mapZoom = 4;

  /* ----------------------------------------------
     LOAD ALL GRIDS FROM SUPABASE (PAGINATION)
  ---------------------------------------------- */
  useEffect(() => {
    async function loadGrids() {
      try {
        setLoadingGrids(true);
        setErrorMsg("");

        const pageSize = 1000;
        let from = 0;
        let allRows = [];

        while (true) {
          const { data, error } = await supabase
            .from("grids_geojson")
            .select("*")
            .range(from, from + pageSize - 1);

          if (error) throw error;
          if (!data || data.length === 0) break;

          allRows = allRows.concat(data);
          if (data.length < pageSize) break;

          from += pageSize;
        }

        const clean = allRows.map((row) => {
          const geom = row.geom || row.geometry;
          return {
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
            downlink: row.downlink,
            uplink: row.uplink,
            umts: row.umts,
            latLngs: geoJsonToLatLngs(geom),
          };
        });

        setGrids(clean);
      } catch (err) {
        console.error(err);
        setErrorMsg("Failed to load grids from database.");
      } finally {
        setLoadingGrids(false);
      }
    }

    loadGrids();
  }, []);

  /* ----------------------------------------------
     DERIVED LISTS (MARKETS + GRIDS)
  ---------------------------------------------- */
  const markets = useMemo(() => {
    const set = new Set(grids.map((g) => g.market).filter(Boolean));
    return Array.from(set).sort();
  }, [grids]);

  const filteredMarketList = useMemo(() => {
    const q = marketSearch.trim().toLowerCase();
    if (!q) return markets;
    return markets.filter((m) => m.toLowerCase().includes(q));
  }, [markets, marketSearch]);

  const gridsForSelectedMarkets = useMemo(() => {
    if (!selectedMarkets.length) return [];
    return grids.filter((g) => selectedMarkets.includes(g.market));
  }, [grids, selectedMarkets]);

  const filteredGridList = useMemo(() => {
    const q = gridSearch.trim().toLowerCase();
    let list = gridsForSelectedMarkets;
    if (q) {
      list = list.filter((g) =>
        `${g.market} ${g.number} ${g.gridCode}`.toLowerCase().includes(q)
      );
    }
    return list;
  }, [gridsForSelectedMarkets, gridSearch]);

  const polygonsForMap = useMemo(
    () =>
      gridsForSelectedMarkets
        .filter((g) => g.latLngs && g.latLngs.length > 2)
        .map((g) => g.latLngs),
    [gridsForSelectedMarkets]
  );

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

  /* ----------------------------------------------
     UTILITY — GET GRIDS THAT HAVE ROUTES
  ---------------------------------------------- */
  function getGridsWithRoutes() {
    return selectedGridIds
      .map((idStr) => ({
        idStr,
        grid: gridsForSelectedMarkets.find((g) => g.idStr === idStr),
        pts: routePointsByGrid[idStr],
      }))
      .filter((x) => x.grid && x.pts && x.pts.length > 1);
  }

  /* ----------------------------------------------
     MULTI-SELECT HANDLERS
  ---------------------------------------------- */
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

  /* ----------------------------------------------
     FIXED GRID ZOOM HANDLER ✔
  ---------------------------------------------- */
  const handleZoomToGrid = (grid) => {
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

    setTimeout(() => {
      setZoomTargetLatLngs(pts);
    }, 50);
  };

  /* ----------------------------------------------
     CLEAR ROUTES
  ---------------------------------------------- */
  const handleClearRoute = () => {
    setRoutePointsByGrid({});
    setSuccessMsg("");
    setErrorMsg("");
  };

  /* ----------------------------------------------
     ROUTE TYPE CHANGE
  ---------------------------------------------- */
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

  /* ----------------------------------------------
     GENERATE ROUTES (WITH MULTI-PASS ENGINE)
  ---------------------------------------------- */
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
        const grid = gridsForSelectedMarkets.find((g) => g.idStr === idStr);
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

      // Auto ZIP download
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

  /* ----------------------------------------------
     BUILD ZIP
  ---------------------------------------------- */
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

  /* ----------------------------------------------
     SAVE ROUTES TO SUPABASE
  ---------------------------------------------- */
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

  /* ----------------------------------------------
     LEFT PANEL UI (LAYOUT A)
  ---------------------------------------------- */
  function LeftPanel() {
    return (
      <div
        style={{
          width: "360px",
          background: "#111827",
          color: "#f3f4f6",
          padding: "20px",
          overflowY: "auto",
          borderRight: "1px solid #1f2937",
        }}
      >
        <h2 style={{ fontSize: "1.25rem", marginBottom: "12px" }}>
          Auto Route Generator
        </h2>

        {errorMsg && (
          <div
            style={{
              background: "#7f1d1d",
              color: "#fecaca",
              padding: "10px",
              borderRadius: "6px",
              marginBottom: "10px",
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
              borderRadius: "6px",
              marginBottom: "10px",
            }}
          >
            {successMsg}
          </div>
        )}

        <div style={{ fontSize: "0.9rem", marginBottom: "12px" }}>
          Loaded grids: {grids.length}
          <br />
          Selected grids: {selectedGridIds.length}
          <br />
          Route points: {totalRoutePoints}
        </div>

        {/* MARKETS */}
        <div style={{ marginBottom: "20px" }}>
          <h3 style={{ marginBottom: "6px" }}>Markets</h3>

          <input
            type="text"
            value={marketSearch}
            onChange={(e) => setMarketSearch(e.target.value)}
            placeholder="Search market"
            style={{
              width: "100%",
              padding: "6px",
              borderRadius: "6px",
              background: "#1f2937",
              border: "1px solid #374151",
              color: "#d1d5db",
              marginBottom: "6px",
            }}
          />

          <div style={{ marginBottom: "6px" }}>
            <button
              onClick={handleSelectAllMarkets}
              style={{
                padding: "4px 8px",
                background: "#374151",
                borderRadius: "4px",
                marginRight: "6px",
              }}
            >
              Select All
            </button>
            <button
              onClick={handleUnselectAllMarkets}
              style={{
                padding: "4px 8px",
                background: "#374151",
                borderRadius: "4px",
              }}
            >
              Unselect
            </button>
          </div>

          <div
            style={{
              maxHeight: "120px",
              overflowY: "auto",
              background: "#1f2937",
              border: "1px solid #374151",
              borderRadius: "6px",
              padding: "6px",
            }}
          >
            {filteredMarketList.map((m) => (
              <label key={m} style={{ display: "block", marginBottom: "4px" }}>
                <input
                  type="checkbox"
                  checked={selectedMarkets.includes(m)}
                  onChange={() => toggleMarket(m)}
                  style={{ marginRight: "6px" }}
                />
                {m}
              </label>
            ))}
          </div>
        </div>

        {/* GRIDS */}
        <div style={{ marginBottom: "20px" }}>
          <h3 style={{ marginBottom: "6px" }}>Grids</h3>

          <input
            type="text"
            placeholder="Search grid"
            value={gridSearch}
            onChange={(e) => setGridSearch(e.target.value)}
            style={{
              width: "100%",
              padding: "6px",
              background: "#1f2937",
              border: "1px solid #374151",
              color: "#d1d5db",
              borderRadius: "6px",
              marginBottom: "6px",
            }}
          />

          <div style={{ marginBottom: "6px" }}>
            <button
              onClick={handleSelectAllGrids}
              style={{
                padding: "4px 8px",
                background: "#374151",
                borderRadius: "4px",
                marginRight: "6px",
              }}
            >
              Select All
            </button>
            <button
              onClick={handleUnselectAllGrids}
              style={{
                padding: "4px 8px",
                background: "#374151",
                borderRadius: "4px",
              }}
            >
              Unselect
            </button>
          </div>

          <div
            style={{
              maxHeight: "200px",
              overflowY: "auto",
              background: "#1f2937",
              border: "1px solid #374151",
              borderRadius: "6px",
              padding: "6px",
            }}
          >
            {filteredGridList.map((g) => (
              <div
                key={g.idStr}
                onClick={(e) => {
                  if (e.target.type !== "checkbox") handleZoomToGrid(g);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  cursor: "pointer",
                  marginBottom: "4px",
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedGridIds.includes(g.idStr)}
                  onChange={() => toggleGrid(g.idStr)}
                  style={{ marginRight: "6px" }}
                />
                {g.market} — {g.number} — {g.gridCode}
              </div>
            ))}
          </div>
        </div>

        {/* ROUTE TYPE */}
        <div style={{ marginBottom: "20px" }}>
          <h3>Route Type</h3>
          {["car", "bike", "boat", "drone"].map((t) => (
            <label key={t} style={{ display: "block", marginBottom: "4px" }}>
              <input
                type="radio"
                name="rtype"
                checked={routeType === t}
                onChange={() => handleRouteTypeChange(t)}
                style={{ marginRight: "6px" }}
              />
              {t.toUpperCase()}
            </label>
          ))}
        </div>

        {/* CAR / BIKE COVERAGE MODES */}
        {(routeType === "car" || routeType === "bike") && (
          <div style={{ marginBottom: "20px" }}>
            <h3>Road Coverage Mode</h3>

            <label style={{ display: "block", marginBottom: "4px" }}>
              <input
                type="radio"
                name="cov"
                checked={carCoverageMode === "dense"}
                onChange={() => setCarCoverageMode("dense")}
                style={{ marginRight: "6px" }}
              />
              Dense (all main roads)
            </label>

            <label style={{ display: "block", marginBottom: "4px" }}>
              <input
                type="radio"
                name="cov"
                checked={carCoverageMode === "sector"}
                onChange={() => setCarCoverageMode("sector")}
                style={{ marginRight: "6px" }}
              />
              Sector-ish (primary/secondary/tertiary)
            </label>

            <label style={{ display: "block", marginBottom: "4px" }}>
              <input
                type="radio"
                name="cov"
                checked={carCoverageMode === "highways"}
                onChange={() => setCarCoverageMode("highways")}
                style={{ marginRight: "6px" }}
              />
              Highways only
            </label>

            <label style={{ display: "block", marginBottom: "4px" }}>
              <input
                type="radio"
                name="cov"
                checked={carCoverageMode === "perimeter"}
                onChange={() => setCarCoverageMode("perimeter")}
                style={{ marginRight: "6px" }}
              />
              Perimeter
            </label>
          </div>
        )}

        {/* BOAT / DRONE SETTINGS */}
        {(routeType === "boat" || routeType === "drone") && (
          <div style={{ marginBottom: "20px" }}>
            <h3>ZigZag Settings</h3>

            <label style={{ display: "block", marginBottom: "4px" }}>
              Spacing:
              <select
                value={zigzagSpacing}
                onChange={(e) => setZigzagSpacing(Number(e.target.value))}
                style={{
                  marginLeft: "6px",
                  padding: "4px",
                  background: "#1f2937",
                  color: "#d1d5db",
                  borderRadius: "4px",
                  border: "1px solid #374151",
                }}
              >
                <option value={500}>500 m</option>
                <option value={750}>750 m</option>
                <option value={950}>950 m</option>
              </select>
            </label>

            <label style={{ display: "block", marginBottom: "4px" }}>
              Direction:
              <select
                value={zigzagDirection}
                onChange={(e) => setZigzagDirection(e.target.value)}
                style={{
                  marginLeft: "6px",
                  padding: "4px",
                  background: "#1f2937",
                  color: "#d1d5db",
                  borderRadius: "4px",
                  border: "1px solid #374151",
                }}
              >
                <option value="auto">Auto</option>
                <option value="horizontal">Horizontal</option>
                <option value="vertical">Vertical</option>
              </select>
            </label>
          </div>
        )}

        {/* ACTION BUTTONS */}
        <button
          onClick={handleGenerateRoutes}
          disabled={generating}
          style={{
            width: "100%",
            padding: "10px",
            background: generating ? "#4b5563" : "#2563eb",
            color: "#fff",
            borderRadius: "6px",
            marginBottom: "10px",
            border: "none",
          }}
        >
          {generating ? "Generating…" : "Generate Routes"}
        </button>

        <button
          onClick={handleSaveRoutes}
          disabled={saving}
          style={{
            width: "100%",
            padding: "10px",
            background: saving ? "#4b5563" : "#059669",
            color: "#fff",
            borderRadius: "6px",
            marginBottom: "10px",
            border: "none",
          }}
        >
          {saving ? "Saving…" : "Save Routes"}
        </button>

        <button
          onClick={handleClearRoute}
          style={{
            width: "100%",
            padding: "10px",
            background: "#374151",
            color: "#e5e7eb",
            borderRadius: "6px",
            marginBottom: "10px",
            border: "none",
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
            width: "100%",
            padding: "10px",
            background: "#7c3aed",
            color: "#f5f3ff",
            borderRadius: "6px",
            border: "none",
          }}
        >
          Download ZIP (All)
        </button>
      </div>
    );
  }

  /* ----------------------------------------------
     END LEFT PANEL
  ---------------------------------------------- */
/*-----------------------------------------------------------------------------------------------------------------------------------------------------------------------
Chunk3
---------------------------------------------------------------------------------------------------------------------------------------------------------------------*/

  /* ----------------------------------------------
     RIGHT PANEL — MAP + POLYGONS + ROUTES (FIXED)
  ---------------------------------------------- */

  // FIX: global state for disabling FitToGrids during zoom
  const [disableFit, setDisableFit] = useState(false);

  function RightPanel() {
    return (
      <div style={{ flex: 1, position: "relative" }}>
        <MapContainer
          center={mapCenter}
          zoom={mapZoom}
          style={{ width: "100%", height: "100%" }}
          zoomControl={true}
        >
          {/* TILE LAYER */}
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
			crossOrigin="anonymous"
			attribution="&copy; OpenStreetMap contributors"
          />

          {/* AUTO-FIT ONLY WHEN:  
               - no grid selected
               - no zoom operation active
               - we have polygons to show
          */}
          {!zoomingToGrid &&
            !selectedGridInfo &&
            polygonsForMap.length > 0 && (
              <FitToGrids polygons={polygonsForMap} />
            )}

          {/* ZOOM TO SPECIFIC GRID (FIXED) */}
          {zoomTargetLatLngs && (
            <ZoomToGrid
              target={zoomTargetLatLngs}
              onDone={() => {
                setZoomTargetLatLngs(null);
                setDisableFit(false); // Re-enable auto-fit after zoom
              }}
            />
          )}

          {/* GRID POLYGONS */}
          {gridsForSelectedMarkets.map((g) => {
            const latLngs = g.latLngs;
            if (!latLngs || latLngs.length < 3) return null;

            return (
              <Polygon
                key={g.idStr}
                positions={latLngs}
                pathOptions={{
                  color: selectedGridIds.includes(g.idStr)
                    ? "#1e40af"
                    : "#1d4ed8",
                  weight: selectedGridIds.includes(g.idStr) ? 3 : 2,
                  fillColor: "#60a5fa",
                  fillOpacity: selectedGridIds.includes(g.idStr)
                    ? 0.45
                    : 0.35,
                }}
                eventHandlers={{
                  click: (e) => {
                    // Select in sidebar
                    setSelectedGridInfo(g);
                    setSelectedGridIds([g.idStr]);

                    // FIXED: disable auto-fit before zoom
                    setDisableFit(true);

                    // FIXED: prevent invalid points
                    const cleanPts = g.latLngs.filter(
                      (p) =>
                        Array.isArray(p) &&
                        p.length === 2 &&
                        !Number.isNaN(p[0]) &&
                        !Number.isNaN(p[1])
                    );
                    if (cleanPts.length >= 3) {
                      setTimeout(() => {
                        setZoomTargetLatLngs(cleanPts);
                      }, 50);
                    }

                    // floating info card
                    setInfoCardPos({
                      x: e.originalEvent.clientX,
                      y: e.originalEvent.clientY,
                    });
                    setShowInfoCard(true);
                  },
                }}
              />
            );
          })}

          {/* ROUTES (RED LINES) */}
          {routesForMap.map((pts, i) => (
            <Polyline
              key={`route-${i}`}
              positions={pts}
              pathOptions={{
                color: "#ff0000",
                weight: 4,
              }}
            />
          ))}
        </MapContainer>

        {/* FLOATING INFO CARD (STABLE) */}
        {showInfoCard && selectedGridInfo && (
          <div
            style={{
              position: "fixed",
              top: infoCardPos.y + 12,
              left: infoCardPos.x + 12,
              background: "rgba(17, 24, 39, 0.95)",
              color: "#f3f4f6",
              padding: "12px",
              borderRadius: "8px",
              zIndex: 99999,
              maxWidth: "260px",
              boxShadow: "0 4px 8px rgba(0,0,0,0.35)",
              pointerEvents: "auto",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginBottom: "8px",
              }}
            >
              <strong>
                {selectedGridInfo.market} — {selectedGridInfo.number} —{" "}
                {selectedGridInfo.gridId}
              </strong>
              <button
                onClick={() => setShowInfoCard(false)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#9ca3af",
                  cursor: "pointer",
                  fontSize: "1.1rem",
                  marginLeft: "8px",
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ fontSize: "0.85rem", lineHeight: "1.2rem" }}>
              <div>Area: {selectedGridInfo.area ?? "N/A"}</div>
              <div>Population: {selectedGridInfo.population ?? "N/A"}</div>
              <div>Road meters: {selectedGridInfo.road_meters ?? "N/A"}</div>
              <div>Frame: {selectedGridInfo.frame ?? "N/A"}</div>
              <div>Downlink: {selectedGridInfo.downlink ?? "N/A"}</div>
              <div>Uplink: {selectedGridInfo.uplink ?? "N/A"}</div>
              <div>UMTS: {selectedGridInfo.umts ?? "N/A"}</div>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ----------------------------------------------
     FINAL RETURN
  ---------------------------------------------- */
  return (
    <div style={{ display: "flex", width: "100%", height: "100vh" }}>
      <LeftPanel />
      <RightPanel />
    </div>
  );
}

export default AutoRouteGeneratorPage;
