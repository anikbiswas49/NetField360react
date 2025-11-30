import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { supabase } from "../supabaseClient";
import * as turf from "@turf/turf";
import JSZip from "jszip";

import StatsPanel from "../components/StatsPanel";
import MarketSelector from "../components/MarketSelector";
import GridSelector from "../components/GridSelector";
import RouteModeSelector from "../components/RouteModeSelector";
import RoadFilterSelector from "../components/RoadFilterSelector";
import DroneBoatOptions from "../components/DroneBoatOptions";

// --------------------------
// BASE MAP LAYERS
// --------------------------
const baseLayers = {
  OpenStreetMap: L.tileLayer(
    "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    { maxZoom: 19 }
  ),

  "Satellite (Esri)": L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 19 }
  ),

  "Terrain (Esri)": L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
    { maxZoom: 19 }
  ),

  "Dark (Carto)": L.tileLayer(
    "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    { maxZoom: 19 }
  ),

  "Light (Carto)": L.tileLayer(
    "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    { maxZoom: 19 }
  ),
};

export default function RoutePlanner() {
  const mapRef = useRef(null);
  const gridLayerRef = useRef(null);
  const gridLayersByIdRef = useRef({});

  const [markets, setMarkets] = useState([]);
  const [selectedMarkets, setSelectedMarkets] = useState([]);
  const [grids, setGrids] = useState([]);
  const [selectedGrids, setSelectedGrids] = useState([]);
  const [routesLayer, setRoutesLayer] = useState(null);

  const [routeModes, setRouteModes] = useState(["car"]);
  const [zigzagSpacing, setZigzagSpacing] = useState(500);
  const [routeStats, setRouteStats] = useState(null);

  // Road type filters (multi-checkbox)
  const [roadTypes, setRoadTypes] = useState({
    all: true,
    main: false,
    freeways: false,
    toll: false,
    skipSmall: false,
  });

  // --------------------------
  // INIT MAP
  // --------------------------
  useEffect(() => {
    if (mapRef.current) return;

    const map = L.map("routeMap", {
      center: [64.8, -147.7],
      zoom: 5,
      preferCanvas: true,
    });

    mapRef.current = map;

    // default base layer + layer control
    baseLayers.OpenStreetMap.addTo(map);
    L.control.layers(baseLayers).addTo(map);

    loadMarkets();
  }, []);

  const loadMarkets = async () => {
    const { data, error } = await supabase
      .from("grids")
      .select("market")
      .not("market", "is", null);

    if (error) {
      console.error("Error loading markets:", error);
      return;
    }

    const unique = [...new Set(data.map((d) => d.market))].sort();
    setMarkets(unique);
  };

  // reload grids when selected markets change
  useEffect(() => {
    loadGridsForMarkets(selectedMarkets);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMarkets]);

  const loadGridsForMarkets = async (marketsList) => {
    if (!mapRef.current) return;

    setSelectedGrids([]);
    setRouteStats(null);

    if (gridLayerRef.current) {
      mapRef.current.removeLayer(gridLayerRef.current);
      gridLayerRef.current = null;
      gridLayersByIdRef.current = {};
    }
    if (routesLayer) {
      mapRef.current.removeLayer(routesLayer);
      setRoutesLayer(null);
    }

    if (!marketsList || marketsList.length === 0) {
      setGrids([]);
      return;
    }

    const { data, error } = await supabase
      .from("grids")
      .select("id, market, number, grid_id, geometry, road_meters")
      .in("market", marketsList);

    if (error) {
      console.error("Error loading grids:", error);
      return;
    }

    setGrids(data || []);

    if (!data || data.length === 0) return;

    const featureCollection = {
      type: "FeatureCollection",
      features: data
        .filter((g) => g.geometry)
        .map((g) => ({
          type: "Feature",
          geometry: g.geometry,
          properties: {
            id: g.id,
            market: g.market,
            number: g.number,
            grid_id: g.grid_id,
            road_meters: g.road_meters ?? 0,
          },
        })),
    };

    const gridLayer = L.geoJSON(featureCollection, {
      style: () => ({
        color: "#003399",
        weight: 1,
        fillColor: "#66ccff",
        fillOpacity: 0.25,
      }),
      onEachFeature: (feature, layer) => {
        const p = feature.properties;
        const gid = p.grid_id;
        gridLayersByIdRef.current[gid] = layer;

        layer.bindPopup(
          `<b>${p.grid_id}</b><br/>
           Market: ${p.market}<br/>
           Number: ${p.number}<br/>
           Road meters: ${p.road_meters}`
        );

        // click polygon toggles selection
        layer.on("click", () => {
          setSelectedGrids((prev) =>
            prev.includes(gid)
              ? prev.filter((id) => id !== gid)
              : [...prev, gid]
          );
        });
      },
    }).addTo(mapRef.current);

    gridLayerRef.current = gridLayer;

    try {
      mapRef.current.fitBounds(gridLayer.getBounds());
    } catch (e) {
      console.warn("Fit bounds on grids failed:", e);
    }
  };

  // update grid polygon styles based on selection
  useEffect(() => {
    const layersById = gridLayersByIdRef.current;
    Object.keys(layersById).forEach((gid) => {
      const layer = layersById[gid];
      const isSelected = selectedGrids.includes(gid);
      layer.setStyle({
        color: isSelected ? "#ff0000" : "#003399",
        weight: isSelected ? 2 : 1,
        fillColor: "#66ccff",
        fillOpacity: isSelected ? 0.45 : 0.25,
      });
    });
  }, [selectedGrids]);

  // AUTO-ZOOM WHEN SELECTING GRIDS
  useEffect(() => {
    if (!mapRef.current) return;
    if (selectedGrids.length === 0) return;

    const layersById = gridLayersByIdRef.current;
    const selectedLayers = selectedGrids
      .map((gid) => layersById[gid])
      .filter((layer) => layer);

    if (selectedLayers.length === 0) return;

    try {
      const group = L.featureGroup(selectedLayers);
      mapRef.current.fitBounds(group.getBounds(), { padding: [30, 30] });
    } catch (e) {
      console.warn("Auto-zoom failed:", e);
    }
  }, [selectedGrids]);

  // --------------------------
  // ROUTE GENERATION HELPERS
  // (currently geometric placeholders; ready for real road engine)
  // --------------------------
  const generateRoadRoutes = (selected) => {
    const features = [];

    selected.forEach((g) => {
      if (!g.geometry) return;

      const bbox = turf.bbox(g.geometry);
      const [minX, minY, maxX, maxY] = bbox;

      routeModes.forEach((mode) => {
        if (mode === "boat" || mode === "drone") return;

        // Placeholder diagonal route, tagged with roadTypes filters
        const line = turf.lineString(
          [
            [minX, minY],
            [maxX, maxY],
          ],
          {
            grid_id: g.grid_id,
            market: g.market,
            number: g.number,
            mode,
            roadTypes: { ...roadTypes }, // snapshot of current filters
          }
        );
        features.push(line);
      });
    });

    return features;
  };

  const generateZigzagRoutes = (selected) => {
    const features = [];

    selected.forEach((g) => {
      if (!g.geometry) return;

      const bbox = turf.bbox(g.geometry);
      const [minX, minY, maxX, maxY] = bbox;

      const spacingDeg = zigzagSpacing / 111000; // approx meters->degrees

      let x = minX;
      let leftToRight = true;

      while (x <= maxX) {
        const start = [x, leftToRight ? minY : maxY];
        const end = [x, leftToRight ? maxY : minY];

        const line = turf.lineString([start, end], {
          grid_id: g.grid_id,
          market: g.market,
          number: g.number,
          mode: routeModes.includes("boat") ? "boat" : "drone",
          spacing: zigzagSpacing,
        });

        features.push(line);

        x += spacingDeg;
        leftToRight = !leftToRight;
      }
    });

    return features;
  };

  // --------------------------
  // STATS CALCULATION
  // --------------------------
  const computeStats = (features, selected) => {
    if (!features || features.length === 0 || selected.length === 0) {
      return {
        selectedCount: selected.length,
        totalKm: 0,
        times: { car: 0, bike: 0, boat: 0, drone: 0 },
        perGrid: [],
      };
    }

    const perGrid = [];
    let totalKm = 0;

    const speeds = {
      car: 40, // km/h
      bike: 15,
      boat: 20,
      drone: 36, // ~10 m/s
    };

    selected.forEach((g) => {
      let gridKm = 0;
      const gridTimes = { car: 0, bike: 0, boat: 0, drone: 0 };

      const gridFeatures = features.filter(
        (f) => f.properties.grid_id === g.grid_id
      );

      gridFeatures.forEach((f) => {
        const km = turf.length(f, { units: "kilometers" });
        gridKm += km;

        const mode = f.properties.mode;
        if (speeds[mode]) {
          gridTimes[mode] += km / speeds[mode];
        }
      });

      totalKm += gridKm;

      perGrid.push({
        grid_id: g.grid_id,
        market: g.market,
        number: g.number,
        distanceKm: gridKm,
        time: gridTimes,
      });
    });

    const totalTimes = { car: 0, bike: 0, boat: 0, drone: 0 };
    perGrid.forEach((g) => {
      totalTimes.car += g.time.car;
      totalTimes.bike += g.time.bike;
      totalTimes.boat += g.time.boat;
      totalTimes.drone += g.time.drone;
    });

    return {
      selectedCount: selected.length,
      totalKm,
      times: totalTimes,
      perGrid,
    };
  };

  // --------------------------
  // GENERATE ROUTES + DRAW + STATS
  // --------------------------
  const generateRoutes = () => {
    if (!mapRef.current) return;

    if (routesLayer) {
      mapRef.current.removeLayer(routesLayer);
    }

    const selected = grids.filter((g) =>
      selectedGrids.includes(g.grid_id)
    );

    if (selected.length === 0) {
      alert("Please select at least one grid.");
      return;
    }

    const roadFeatures =
      routeModes.includes("car") || routeModes.includes("bike")
        ? generateRoadRoutes(selected)
        : [];

    const zigzagNeeded =
      routeModes.includes("boat") || routeModes.includes("drone");

    const zigzagFeatures = zigzagNeeded
      ? generateZigzagRoutes(selected)
      : [];

    const allFeatures = [...roadFeatures, ...zigzagFeatures];

    // compute and store stats
    const stats = computeStats(allFeatures, selected);
    setRouteStats(stats);

    const layer = L.geoJSON(
      { type: "FeatureCollection", features: allFeatures },
      {
        style: (f) => {
          const mode = f.properties.mode;
          if (mode === "boat") return { color: "#0000ff", weight: 2 };
          if (mode === "drone") return { color: "#00aa00", weight: 2 };
          if (mode === "bike") return { color: "#ff8800", weight: 2 };
          return { color: "#ff0000", weight: 2 }; // car
        },
      }
    ).addTo(mapRef.current);

    setRoutesLayer(layer);

    try {
      mapRef.current.fitBounds(layer.getBounds());
    } catch (e) {
      console.warn("Fit bounds on routes failed:", e);
    }
  };

  // --------------------------
  // EXPORT HELPERS
  // --------------------------
  const getOuterRing = (geometry) => {
    if (!geometry) return null;
    if (geometry.type === "Polygon") return geometry.coordinates[0];
    if (geometry.type === "MultiPolygon") return geometry.coordinates[0][0];
    return null;
  };

  const coordsToKmlString = (coords) => {
    if (!coords || coords.length === 0) return "";
    const first = coords[0];
    const last = coords[coords.length - 1];
    const ring =
      first[0] === last[0] && first[1] === last[1]
        ? coords
        : [...coords, first];
    return ring.map((c) => `${c[0]},${c[1]},0`).join(" ");
  };

  const makeSafeFilePart = (str) =>
    String(str).replace(/[^a-zA-Z0-9_-]+/g, "_");

  const buildRoutesForGrid = (g) => {
    const roadFeats =
      routeModes.includes("car") || routeModes.includes("bike")
        ? generateRoadRoutes([g])
        : [];

    const zigzagNeeded =
      routeModes.includes("boat") || routeModes.includes("drone");

    const zigzagFeats = zigzagNeeded
      ? generateZigzagRoutes([g])
      : [];

    return [...roadFeats, ...zigzagFeats];
  };

  const buildRoutesForAllSelected = (selected) => {
    const roadFeats =
      routeModes.includes("car") || routeModes.includes("bike")
        ? generateRoadRoutes(selected)
        : [];
    const zigzagNeeded =
      routeModes.includes("boat") || routeModes.includes("drone");
    const zigzagFeats = zigzagNeeded
      ? generateZigzagRoutes(selected)
      : [];
    return [...roadFeats, ...zigzagFeats];
  };

  // --------------------------
  // PER-GRID + MASTER KML/HTML ZIP
  // --------------------------
  const downloadZip = async () => {
    if (selectedGrids.length === 0) {
      alert("Select at least one grid.");
      return;
    }

    const zip = new JSZip();
    const selected = grids.filter((g) =>
      selectedGrids.includes(g.grid_id)
    );

    // Per-grid KML + HTML
    selected.forEach((g) => {
      if (!g.geometry) return;

      const outerRing = getOuterRing(g.geometry);
      const polygonCoordsStr = coordsToKmlString(outerRing);

      const routes = buildRoutesForGrid(g);

      const safeMarket = makeSafeFilePart(g.market);
      const nameBase = `${safeMarket}_${g.number}_${g.grid_id}`;

      const routePlacemarks = routes
        .map((r, idx) => {
          const coordsStr = r.geometry.coordinates
            .map((c) => `${c[0]},${c[1]},0`)
            .join(" ");
          const mode = r.properties.mode;
          return `
  <Placemark>
    <name>${nameBase} Route ${idx + 1} (${mode})</name>
    <LineString><coordinates>${coordsStr}</coordinates></LineString>
  </Placemark>`;
        })
        .join("\n");

      const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>${nameBase}</name>
  ${routePlacemarks}
  <Placemark>
    <name>${nameBase} Grid</name>
    <Polygon>
      <outerBoundaryIs>
        <LinearRing>
          <coordinates>${polygonCoordsStr}</coordinates>
        </LinearRing>
      </outerBoundaryIs>
    </Polygon>
  </Placemark>
</Document>
</kml>`;

      zip.file(`${nameBase}.kml`, kml);

      const gridGeoJSON = {
        type: "Feature",
        geometry: g.geometry,
        properties: {},
      };

      const routesGeoJSON = {
        type: "FeatureCollection",
        features: routes,
      };

      const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>${nameBase} Route</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet/dist/leaflet.css" />
<style>
  #map { height: 100vh; width: 100%; margin: 0; padding: 0; }
  body { margin: 0; padding: 0; }
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet/dist/leaflet.js"></script>
<script>
  const map = L.map("map").setView([64.8, -147.7], 5);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19
  }).addTo(map);

  const gridData = ${JSON.stringify(gridGeoJSON)};
  const routesData = ${JSON.stringify(routesGeoJSON)};

  const gridLayer = L.geoJSON(gridData, {
    style: {
      color: "#003399",
      weight: 2,
      fillColor: "#66ccff",
      fillOpacity: 0.35
    }
  }).addTo(map);

  const routesLayer = L.geoJSON(routesData, {
    style: function(f) {
      const mode = f.properties.mode;
      if (mode === "boat") return { color: "#0000ff", weight: 3 };
      if (mode === "drone") return { color: "#00aa00", weight: 3 };
      if (mode === "bike") return { color: "#ff8800", weight: 3 };
      return { color: "#ff0000", weight: 3 };
    }
  }).addTo(map);

  const group = L.featureGroup([gridLayer, routesLayer]);
  map.fitBounds(group.getBounds());
</script>
</body>
</html>`;

      zip.file(`${nameBase}.html`, html);
    });

    // MASTER combined KML + HTML
    const allRoutes = buildRoutesForAllSelected(selected);

    if (allRoutes.length > 0) {
      const masterName = "MasterRoute";

      const masterRoutePlacemarks = allRoutes
        .map((r, idx) => {
          const coordsStr = r.geometry.coordinates
            .map((c) => `${c[0]},${c[1]},0`)
            .join(" ");
          const mode = r.properties.mode;
          const gridId = r.properties.grid_id;
          return `
  <Placemark>
    <name>${masterName} ${idx + 1} (${mode}) [${gridId}]</name>
    <LineString><coordinates>${coordsStr}</coordinates></LineString>
  </Placemark>`;
        })
        .join("\n");

      const masterPolygons = selected
        .map((g) => {
          if (!g.geometry) return "";
          const outer = getOuterRing(g.geometry);
          const coordsStr = coordsToKmlString(outer);
          const safeMarket = makeSafeFilePart(g.market);
          const base = `${safeMarket}_${g.number}_${g.grid_id}`;
          return `
  <Placemark>
    <name>${base} Grid</name>
    <Polygon>
      <outerBoundaryIs>
        <LinearRing>
          <coordinates>${coordsStr}</coordinates>
        </LinearRing>
      </outerBoundaryIs>
    </Polygon>
  </Placemark>`;
        })
        .join("\n");

      const masterKml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>${masterName}</name>
  ${masterRoutePlacemarks}
  ${masterPolygons}
</Document>
</kml>`;

      zip.file(`${masterName}.kml`, masterKml);

      const masterGridFeatures = selected
        .filter((g) => g.geometry)
        .map((g) => ({
          type: "Feature",
          geometry: g.geometry,
          properties: {
            market: g.market,
            number: g.number,
            grid_id: g.grid_id,
          },
        }));

      const masterGridGeoJSON = {
        type: "FeatureCollection",
        features: masterGridFeatures,
      };

      const masterRoutesGeoJSON = {
        type: "FeatureCollection",
        features: allRoutes,
      };

      const masterHtml = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>${masterName}</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet/dist/leaflet.css" />
<style>
  #map { height: 100vh; width: 100%; margin: 0; padding: 0; }
  body { margin: 0; padding: 0; }
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet/dist/leaflet.js"></script>
<script>
  const map = L.map("map").setView([64.8, -147.7], 5);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19
  }).addTo(map);

  const gridData = ${JSON.stringify(masterGridGeoJSON)};
  const routesData = ${JSON.stringify(masterRoutesGeoJSON)};

  const gridLayer = L.geoJSON(gridData, {
    style: {
      color: "#003399",
      weight: 2,
      fillColor: "#66ccff",
      fillOpacity: 0.35
    }
  }).addTo(map);

  const routesLayer = L.geoJSON(routesData, {
    style: function(f) {
      const mode = f.properties.mode;
      if (mode === "boat") return { color: "#0000ff", weight: 3 };
      if (mode === "drone") return { color: "#00aa00", weight: 3 };
      if (mode === "bike") return { color: "#ff8800", weight: 3 };
      return { color: "#ff0000", weight: 3 };
    }
  }).addTo(map);

  const group = L.featureGroup([gridLayer, routesLayer]);
  map.fitBounds(group.getBounds());
</script>
</body>
</html>`;

      zip.file(`${masterName}.html`, masterHtml);
    }

    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = "routes_kml_html.zip";
    a.click();
    URL.revokeObjectURL(url);
  };

  // --------------------------
  // GPX HELPERS
  // --------------------------
  const buildGpxForGrid = (g, routes) => {
    const safeMarket = makeSafeFilePart(g.market);
    const nameBase = `${safeMarket}_${g.number}_${g.grid_id}`;

    const trksegs = routes
      .filter((r) => r.geometry && r.geometry.type === "LineString")
      .map((r) => {
        const pts = r.geometry.coordinates
          .map(
            (c) =>
              `<trkpt lat="${c[1]}" lon="${c[0]}"><ele>0</ele></trkpt>`
          )
          .join("\n      ");
        return `
    <trkseg>
      ${pts}
    </trkseg>`;
      })
      .join("\n");

    return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="EasyDTPlanner" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${nameBase}</name>${trksegs}
  </trk>
</gpx>`;
  };

  const buildGpxForAll = (routes) => {
    const trksegs = routes
      .filter((r) => r.geometry && r.geometry.type === "LineString")
      .map((r) => {
        const pts = r.geometry.coordinates
          .map(
            (c) =>
              `<trkpt lat="${c[1]}" lon="${c[0]}"><ele>0</ele></trkpt>`
          )
          .join("\n      ");
        return `
    <trkseg>
      ${pts}
    </trkseg>`;
      })
      .join("\n");

    return `<?xml version="1.1" encoding="UTF-8"?>
<gpx version="1.1" creator="EasyDTPlanner" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>MasterRoute</name>${trksegs}
  </trk>
</gpx>`;
  };

  const downloadGpxZip = async () => {
    if (selectedGrids.length === 0) {
      alert("Select at least one grid.");
      return;
    }

    const zip = new JSZip();
    const selected = grids.filter((g) =>
      selectedGrids.includes(g.grid_id)
    );

    const allRoutes = [];

    selected.forEach((g) => {
      const routes = buildRoutesForGrid(g);
      allRoutes.push(...routes);
      const gpx = buildGpxForGrid(g, routes);

      const safeMarket = makeSafeFilePart(g.market);
      const nameBase = `${safeMarket}_${g.number}_${g.grid_id}`;

      zip.file(`${nameBase}.gpx`, gpx);
    });

    if (allRoutes.length > 0) {
      const masterGpx = buildGpxForAll(allRoutes);
      zip.file("MasterRoute.gpx", masterGpx);
    }

    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = "routes_gpx.zip";
    a.click();
    URL.revokeObjectURL(url);
  };

  // --------------------------
  // SIMPLE 3D VIEWER (MAPLIBRE)
  // --------------------------
  const open3DViewer = () => {
    if (selectedGrids.length === 0) {
      alert("Select at least one grid.");
      return;
    }

    const selected = grids.filter((g) =>
      selectedGrids.includes(g.grid_id)
    );
    const routes = buildRoutesForAllSelected(selected);

    if (routes.length === 0) {
      alert("Generate routes first (Car/Bike/Boat/Drone).");
      return;
    }

    const gridFeatures = selected
      .filter((g) => g.geometry)
      .map((g) => ({
        type: "Feature",
        geometry: g.geometry,
        properties: {
          market: g.market,
          number: g.number,
          grid_id: g.grid_id,
        },
      }));

    const gridGeoJSON = {
      type: "FeatureCollection",
      features: gridFeatures,
    };

    const routesGeoJSON = {
      type: "FeatureCollection",
      features: routes,
    };

    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>3D Route View</title>
<link
  href="https://unpkg.com/maplibre-gl/dist/maplibre-gl.css"
  rel="stylesheet"
/>
<style>
  body, html { margin: 0; padding: 0; height: 100%; }
  #map { width: 100%; height: 100%; }
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/maplibre-gl/dist/maplibre-gl.js"></script>
<script>
  const map = new maplibregl.Map({
    container: "map",
    style: "https://demotiles.maplibre.org/style.json",
    center: [-147.7, 64.8],
    zoom: 5,
    pitch: 60,
    bearing: 30,
  });

  map.on("load", function () {
    const gridData = ${JSON.stringify(gridGeoJSON)};
    const routesData = ${JSON.stringify(routesGeoJSON)};

    map.addSource("grids", {
      type: "geojson",
      data: gridData
    });

    map.addLayer({
      id: "grid-fill",
      type: "fill",
      source: "grids",
      paint: {
        "fill-color": "#66ccff",
        "fill-opacity": 0.3
      }
    });

    map.addLayer({
      id: "grid-outline",
      type: "line",
      source: "grids",
      paint: {
        "line-color": "#003399",
        "line-width": 2
      }
    });

    map.addSource("routes", {
      type: "geojson",
      data: routesData
    });

    map.addLayer({
      id: "routes-line",
      type: "line",
      source: "routes",
      paint: {
        "line-color": [
          "match",
          ["get", "mode"],
          "boat", "#0000ff",
          "drone", "#00aa00",
          "bike", "#ff8800",
          "#ff0000"
        ],
        "line-width": 3
      }
    });

    const bounds = new maplibregl.LngLatBounds();

    gridData.features.forEach(f => {
      const coords = f.geometry.type === "Polygon"
        ? f.geometry.coordinates[0]
        : f.geometry.type === "MultiPolygon"
          ? f.geometry.coordinates[0][0]
          : null;
      if (coords) {
        coords.forEach(c => bounds.extend(c));
      }
    });

    routesData.features.forEach(f => {
      if (f.geometry.type === "LineString") {
        f.geometry.coordinates.forEach(c => bounds.extend(c));
      }
    });

    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, { padding: 40, pitch: 60, bearing: 30 });
    }
  });
</script>
</body>
</html>`;

    const w = window.open("", "_blank");
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
    } else {
      alert("Popup blocked. Please allow popups for this site.");
    }
  };

  // --------------------------
  // RENDER
  // --------------------------
  return (
    <div style={{ display: "flex", height: "100%" }}>
      <div
        style={{
          width: "360px",
          padding: "15px",
          background: "#f5f5f5",
          borderRight: "1px solid #ddd",
          fontSize: "0.9rem",
          display: "flex",
          flexDirection: "column",
          gap: "8px",
        }}
      >
        <h3>Route Planner</h3>

        <MarketSelector
          markets={markets}
          selectedMarkets={selectedMarkets}
          onChange={setSelectedMarkets}
        />

        <GridSelector
          grids={grids}
          selectedGrids={selectedGrids}
          onChange={setSelectedGrids}
        />

        <RouteModeSelector
          routeModes={routeModes}
          onChange={setRouteModes}
        />

        <RoadFilterSelector
          roadTypes={roadTypes}
          setRoadTypes={setRoadTypes}
        />

        <DroneBoatOptions
          spacing={zigzagSpacing}
          setSpacing={setZigzagSpacing}
        />

        <button
          onClick={generateRoutes}
          style={{
            width: "100%",
            padding: "10px",
            marginTop: "4px",
            background: "#0b5ed7",
            color: "#fff",
            border: "none",
            cursor: "pointer",
          }}
        >
          Generate Routes
        </button>

        <button
          onClick={downloadZip}
          style={{
            width: "100%",
            padding: "10px",
            marginTop: "4px",
            background: "#198754",
            color: "#fff",
            border: "none",
            cursor: "pointer",
          }}
        >
          Download ZIP (KML + HTML + Master)
        </button>

        <button
          onClick={downloadGpxZip}
          style={{
            width: "100%",
            padding: "10px",
            marginTop: "4px",
            background: "#6c757d",
            color: "#fff",
            border: "none",
            cursor: "pointer",
          }}
        >
          Download GPX ZIP (per-grid + Master)
        </button>

        <button
          onClick={open3DViewer}
          style={{
            width: "100%",
            padding: "10px",
            marginTop: "4px",
            background: "#6610f2",
            color: "#fff",
            border: "none",
            cursor: "pointer",
          }}
        >
          Open 3D View (MapLibre)
        </button>

        <StatsPanel stats={routeStats} />
      </div>

      <div id="routeMap" style={{ flexGrow: 1 }}></div>
    </div>
  );
}
