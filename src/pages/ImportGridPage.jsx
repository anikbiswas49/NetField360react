// src/pages/ImportGridPage.jsx

import React, { useEffect, useState, useMemo } from "react";
import UnifiedMap from "../map/UnifiedMap.jsx";
import { GeoJSON, useMapEvents } from "react-leaflet";
import L from "leaflet";
import supabase from "../supabaseClient";
import "./PageCommon.css";

// Build display label: Market_Number_Grid-ID
function buildGridLabel(row) {
  return `${row.market}_${row.number}_${row.grid_id}`;
}

// Convert PostGIS geometry -> GeoJSON object
function postgisToGeoJSON(geometry) {
  if (!geometry) return null;

  if (typeof geometry === "object" && geometry.type) return geometry;

  if (typeof geometry === "string") {
    try {
      const parsed = JSON.parse(geometry);
      if (parsed && parsed.type) return parsed;
    } catch (err) {
      console.warn("Failed to parse geometry string:", err);
    }
  }

  console.warn("Unsupported geometry format:", geometry);
  return null;
}

// Get a "center" point [lat, lon] from MULTIPOLYGON / POLYGON
function getPolygonCenter(feature) {
  try {
    if (!feature || !feature.geometry) return [39.5, -98.35];

    const geom = feature.geometry;
    let coords = geom.coordinates;
    if (!coords) return [39.5, -98.35];

    // MultiPolygon → use first polygon
    if (geom.type === "MultiPolygon") {
      coords = coords[0];
    }

    const outerRing = coords[0];
    if (!Array.isArray(outerRing) || !outerRing.length) {
      return [39.5, -98.35];
    }

    const mid = outerRing[Math.floor(outerRing.length / 2)];
    const [lon, lat] = mid;
    return [lat, lon];
  } catch (err) {
    console.warn("Failed to compute polygon center:", err);
    return [39.5, -98.35];
  }
}

// Download helper
function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Convert filtered grids (with geometry) -> GeoJSON FeatureCollection
function gridsToGeoJSON(gridsWithGeom) {
  return {
    type: "FeatureCollection",
    features: gridsWithGeom.map((g) => ({
      type: "Feature",
      geometry: g.feature.geometry,
      properties: {
        id: g.id,
        market: g.market,
        number: g.number,
        grid_id: g.grid_id,
        population: g.population,
        area: g.area,
        road_meters: g.road_meters,
        frame: g.frame,
        label: g.label,
        project_id: g.project_id,
        vendor_id: g.vendor_id,
      },
    })),
  };
}

// Convert filtered grids (with geometry) -> simple KML
function gridsToKml(gridsWithGeom) {
  const placemarks = gridsWithGeom
    .map((g) => {
      const geom = g.feature.geometry;
      const name = g.label;

      let coordinatesStr = "";

      try {
        if (geom.type === "Polygon") {
          const ring = geom.coordinates[0];
          coordinatesStr = ring.map((pt) => `${pt[0]},${pt[1]},0`).join(" ");
        } else if (geom.type === "MultiPolygon") {
          const firstPoly = geom.coordinates[0][0];
          coordinatesStr = firstPoly
            .map((pt) => `${pt[0]},${pt[1]},0`)
            .join(" ");
        }
      } catch (err) {
        console.warn("Failed to build KML coordinates for grid", g.id, err);
      }

      if (!coordinatesStr) return "";

      return `
      <Placemark>
        <name>${name}</name>
        <ExtendedData>
          <Data name="market"><value>${g.market ?? ""}</value></Data>
          <Data name="number"><value>${g.number ?? ""}</value></Data>
          <Data name="grid_id"><value>${g.grid_id ?? ""}</value></Data>
          <Data name="population"><value>${g.population ?? ""}</value></Data>
          <Data name="area"><value>${g.area ?? ""}</value></Data>
          <Data name="road_meters"><value>${g.road_meters ?? ""}</value></Data>
          <Data name="frame"><value>${g.frame ?? ""}</value></Data>
          <Data name="project_id"><value>${g.project_id ?? ""}</value></Data>
          <Data name="vendor_id"><value>${g.vendor_id ?? ""}</value></Data>
        </ExtendedData>
        <Polygon>
          <outerBoundaryIs>
            <LinearRing>
              <coordinates>
                ${coordinatesStr}
              </coordinates>
            </LinearRing>
          </outerBoundaryIs>
        </Polygon>
      </Placemark>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Filtered Grids</name>
    ${placemarks}
  </Document>
</kml>`;
}

// LOD layer: only render polygons whose centers are inside current map bounds
function GridPolygonsLayer({
  grids,
  selectedId,
  zoomTargetFeature,
  onZoomComplete,
}) {
  const [bounds, setBounds] = useState(null);

  const map = useMapEvents({
    load() {
      setBounds(map.getBounds());
    },
    moveend() {
      setBounds(map.getBounds());
    },
    zoomend() {
      setBounds(map.getBounds());
    },
  });

  const visibleGrids = useMemo(() => {
    if (!bounds) return grids;
    return grids.filter((g) => {
      if (!g.center) return false;
      return bounds.contains(g.center);
    });
  }, [grids, bounds]);

  // Auto-zoom when a zoom target feature is provided
  useEffect(() => {
    if (!zoomTargetFeature) return;
    try {
      const layer = L.geoJSON(zoomTargetFeature);
      const fitBounds = layer.getBounds();
      if (fitBounds.isValid()) {
        map.fitBounds(fitBounds, { maxZoom: 13, padding: [40, 40] });
      }
    } catch (err) {
      console.warn("Failed to zoom to feature:", err);
    } finally {
      onZoomComplete && onZoomComplete();
    }
  }, [zoomTargetFeature, map, onZoomComplete]);

  return (
    <>
      {visibleGrids.map((g) => (
        <GeoJSON
          key={g.id}
          data={g.feature}
          style={{
            color: selectedId === g.id ? "#22c55e" : "rgba(59,130,246,0.9)",
            weight: selectedId === g.id ? 2.2 : 1.1,
            fillColor:
              selectedId === g.id
                ? "rgba(34,197,94,0.2)"
                : "rgba(37,99,235,0.12)",
            fillOpacity: 0.35,
          }}
        />
      ))}
    </>
  );
}

function ImportGridPage() {
  // --- Core data ---
  const [grids, setGrids] = useState([]); // rows from grids_light (no geometry)
  const [projects, setProjects] = useState([]);
  const [vendors, setVendors] = useState([]);

  const [geometryById, setGeometryById] = useState({}); // { id: Feature }
  const [centerById, setCenterById] = useState({}); // { id: [lat, lon] }

  const [selectedGridId, setSelectedGridId] = useState(null);
  const [zoomTargetId, setZoomTargetId] = useState(null);

  const [uploadInfo, setUploadInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingGeometry, setLoadingGeometry] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // --- Filters ---
  const [filterMarket, setFilterMarket] = useState("");
  const [filterGridId, setFilterGridId] = useState("");
  const [selectedFrames, setSelectedFrames] = useState([]);

  const [popMin, setPopMin] = useState("");
  const [popMax, setPopMax] = useState("");
  const [areaMin, setAreaMin] = useState("");
  const [areaMax, setAreaMax] = useState("");
  const [roadMin, setRoadMin] = useState("");
  const [roadMax, setRoadMax] = useState("");

  const [filterProjectId, setFilterProjectId] = useState("");
  const [filterVendorId, setFilterVendorId] = useState("");
  const [projectSearch, setProjectSearch] = useState("");
  const [vendorSearch, setVendorSearch] = useState("");

  // --- Load grids (attributes only) from grids_light, with manual pagination ---
  useEffect(() => {
    async function loadGrids() {
      try {
        setLoading(true);
        setErrorMsg("");

        const PAGE_SIZE = 1000;
        let allRows = [];
        let page = 0;

        // We loop until a page returns < PAGE_SIZE rows
        // Also guard with a max of 50k rows just in case.
        while (page < 50) {
          const from = page * PAGE_SIZE;
          const to = from + PAGE_SIZE - 1;

          const { data, error } = await supabase
            .from("grids_light")
            .select("*")
            .order("market", { ascending: true })
            .order("number", { ascending: true })
            .range(from, to);

          if (error) {
            console.error("Supabase error loading grids_light:", error);
            setErrorMsg(error.message);
            break;
          }

          if (!data || data.length === 0) {
            // no more rows
            break;
          }

          allRows = allRows.concat(
            data.map((row) => ({
              ...row,
              label: buildGridLabel(row),
            }))
          );

          if (data.length < PAGE_SIZE) {
            // last page
            break;
          }

          page += 1;
        }

        setGrids(allRows);
        if (allRows.length > 0) {
          setSelectedGridId(allRows[0].id);
        }
      } catch (err) {
        console.error("Unexpected error loading grids:", err);
        setErrorMsg(String(err.message || err));
      } finally {
        setLoading(false);
      }
    }

    loadGrids();
  }, []);

  // --- Load projects and vendors for filters ---
  useEffect(() => {
    async function loadMeta() {
      try {
        const { data: proj, error: projErr } = await supabase
          .from("projects")
          .select("id, name")
          .order("name", { ascending: true });

        if (!projErr && proj) setProjects(proj);

        const { data: vend, error: vendErr } = await supabase
          .from("vendors")
          .select("id, name")
          .order("name", { ascending: true });

        if (!vendErr && vend) setVendors(vend);
      } catch (err) {
        console.error("Error loading projects/vendors:", err);
      }
    }

    loadMeta();
  }, []);

  // --- Maps for project/vendor names ---
  const projectMap = useMemo(() => {
    const m = {};
    projects.forEach((p) => {
      m[p.id] = p.name;
    });
    return m;
  }, [projects]);

  const vendorMap = useMemo(() => {
    const m = {};
    vendors.forEach((v) => {
      m[v.id] = v.name;
    });
    return m;
  }, [vendors]);

  // --- Load ALL geometry for existing grids, in batches ---
  useEffect(() => {
    if (!grids.length) return;

    async function loadGeometryInBatches() {
      try {
        setLoadingGeometry(true);
        const ids = grids.map((g) => g.id);
        const BATCH_SIZE = 500;

        for (let i = 0; i < ids.length; i += BATCH_SIZE) {
          const chunkIds = ids.slice(i, i + BATCH_SIZE);

          const { data, error } = await supabase
            .from("grids")
            .select("id, geometry")
            .in("id", chunkIds);

          if (error) {
            console.error("Error loading geometry batch:", error);
            break;
          }

          const newGeom = {};
          const newCenters = {};

          (data || []).forEach((row) => {
            const geom = postgisToGeoJSON(row.geometry);
            if (!geom) return;

            let feature;
            if (geom.type === "Feature") {
              feature = geom;
            } else if (geom.type) {
              feature = {
                type: "Feature",
                geometry: geom,
                properties: {},
              };
            } else {
              return;
            }

            const center = getPolygonCenter(feature);
            newGeom[row.id] = feature;
            newCenters[row.id] = center;
          });

          if (Object.keys(newGeom).length > 0) {
            setGeometryById((prev) => ({ ...prev, ...newGeom }));
            setCenterById((prev) => ({ ...prev, ...newCenters }));
          }
        }
      } catch (err) {
        console.error("Unexpected error loading geometry:", err);
      } finally {
        setLoadingGeometry(false);
      }
    }

    loadGeometryInBatches();
  }, [grids]);

  // --- Unique filters ---
  const uniqueMarkets = useMemo(() => {
    const set = new Set(grids.map((g) => g.market).filter(Boolean));
    return Array.from(set).sort();
  }, [grids]);

  const uniqueFrames = useMemo(() => {
    const set = new Set(grids.map((g) => g.frame).filter(Boolean));
    return Array.from(set).sort();
  }, [grids]);

  // Grid ID suggestions
  const gridIdSuggestions = useMemo(() => {
    if (!filterGridId) return [];
    const lower = filterGridId.toLowerCase();
    return grids
      .filter(
        (g) => g.grid_id && g.grid_id.toLowerCase().includes(lower)
      )
      .slice(0, 5);
  }, [grids, filterGridId]);

  // --- Attribute filtering ---
  const filteredGrids = useMemo(() => {
    return grids.filter((g) => {
      // Market filter (substring)
      const matchMarket =
        !filterMarket ||
        (g.market &&
          g.market.toLowerCase().includes(filterMarket.toLowerCase()));

      // Grid ID filter
      const matchGridId =
        !filterGridId ||
        (g.grid_id &&
          g.grid_id.toLowerCase().includes(filterGridId.toLowerCase()));

      // Frame chips
      const matchFrame =
        selectedFrames.length === 0 ||
        (g.frame && selectedFrames.includes(g.frame));

      // Project filter
      const matchProject =
        !filterProjectId || g.project_id === filterProjectId;

      // Vendor filter
      const matchVendor =
        !filterVendorId || g.vendor_id === filterVendorId;

      // Numeric filters
      const pop = g.population != null ? Number(g.population) : null;
      const area = g.area != null ? Number(g.area) : null;
      const road = g.road_meters != null ? Number(g.road_meters) : null;

      const matchPopMin = !popMin || (pop != null && pop >= Number(popMin));
      const matchPopMax = !popMax || (pop != null && pop <= Number(popMax));

      const matchAreaMin =
        !areaMin || (area != null && area >= Number(areaMin));
      const matchAreaMax =
        !areaMax || (area != null && area <= Number(areaMax));

      const matchRoadMin =
        !roadMin || (road != null && road >= Number(roadMin));
      const matchRoadMax =
        !roadMax || (road != null && road <= Number(roadMax));

      return (
        matchMarket &&
        matchGridId &&
        matchFrame &&
        matchProject &&
        matchVendor &&
        matchPopMin &&
        matchPopMax &&
        matchAreaMin &&
        matchAreaMax &&
        matchRoadMin &&
        matchRoadMax
      );
    });
  }, [
    grids,
    filterMarket,
    filterGridId,
    selectedFrames,
    filterProjectId,
    filterVendorId,
    popMin,
    popMax,
    areaMin,
    areaMax,
    roadMin,
    roadMax,
  ]);

  const selectedGrid = useMemo(
    () => filteredGrids.find((g) => g.id === selectedGridId) || null,
    [filteredGrids, selectedGridId]
  );

  // Combine attributes + geometry for map
  const gridsWithGeometry = useMemo(() => {
    return filteredGrids
      .map((g) => {
        const feature = geometryById[g.id];
        const center = centerById[g.id];
        if (!feature || !center) return null;
        return { ...g, feature, center };
      })
      .filter(Boolean);
  }, [filteredGrids, geometryById, centerById]);

  // Zoom target feature for GridPolygonsLayer
  const zoomTargetFeature = useMemo(() => {
    if (!zoomTargetId) return null;
    const feature = geometryById[zoomTargetId];
    if (!feature) return null;
    return feature;
  }, [zoomTargetId, geometryById]);

  // Handlers
  const handleFileChange = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    setUploadInfo({
      count: files.length,
      names: files.map((f) => f.name),
    });

    console.log("Grid files selected:", files);
    // TODO: parse + upload to Supabase later
  };

  const handleGridSelect = (grid) => {
    setSelectedGridId(grid.id);
    setZoomTargetId(grid.id);
  };

  const toggleFrameChip = (frameValue) => {
    setSelectedFrames((prev) =>
      prev.includes(frameValue)
        ? prev.filter((f) => f !== frameValue)
        : [...prev, frameValue]
    );
  };

  const clearFilters = () => {
    setFilterMarket("");
    setFilterGridId("");
    setSelectedFrames([]);
    setPopMin("");
    setPopMax("");
    setAreaMin("");
    setAreaMax("");
    setRoadMin("");
    setRoadMax("");
    setFilterProjectId("");
    setFilterVendorId("");
    setProjectSearch("");
    setVendorSearch("");
  };

  const handleUseGridIdSuggestion = (id) => {
    setFilterGridId(id);
  };

  const handleExportGeoJSON = () => {
    const fc = gridsToGeoJSON(gridsWithGeometry);
    downloadFile(
      "filtered_grids.geojson",
      JSON.stringify(fc, null, 2),
      "application/geo+json"
    );
  };

  const handleExportKml = () => {
    const kml = gridsToKml(gridsWithGeometry);
    downloadFile(
      "filtered_grids.kml",
      kml,
      "application/vnd.google-earth.kml+xml"
    );
  };

  const handleProjectSelect = (proj) => {
    setFilterProjectId(proj ? proj.id : "");
    setProjectSearch(proj ? proj.name : "");
  };

  const handleVendorSelect = (vend) => {
    setFilterVendorId(vend ? vend.id : "");
    setVendorSearch(vend ? vend.name : "");
  };

  return (
    <div className="page-grid">
      {/* LEFT PANEL */}
      <div className="card">
        <div className="card-header">
          <h2>Import Grid</h2>
          <p style={{ fontSize: "0.78rem" }}>
            Browse and filter all grids from Supabase. Project and vendor tags
            will be used later for assignment and dashboards.
          </p>
        </div>

        <div
          className="card-body"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            height: "100%",
            minHeight: 0,
          }}
        >
          {/* Upload area */}
          <div className="file-upload-area" style={{ gap: 8 }}>
            <label
              className="file-drop-zone"
              onClick={() =>
                document.getElementById("grid-file-input")?.click()
              }
              style={{ padding: "14px 12px" }}
            >
              <span className="file-drop-title" style={{ fontSize: "0.82rem" }}>
                Drop grid files here
              </span>
              <span
                className="file-drop-subtitle"
                style={{ fontSize: "0.76rem" }}
              >
                or click to browse (.kml / .kmz)
              </span>
            </label>

            <input
              id="grid-file-input"
              type="file"
              accept=".kml,.kmz"
              multiple
              className="file-input-hidden"
              onChange={handleFileChange}
            />

            <div className="upload-hints" style={{ fontSize: "0.74rem" }}>
              <span>✓ Max 20 files per import</span>
              <span>✓ Files will be validated before saving</span>
            </div>

            {uploadInfo && (
              <div
                style={{
                  marginTop: 4,
                  padding: 6,
                  fontSize: "0.74rem",
                  borderRadius: 8,
                  border: "1px solid rgba(55,65,81,0.8)",
                  background: "rgba(15,23,42,0.9)",
                }}
              >
                <div style={{ marginBottom: 2 }}>
                  Selected files: {uploadInfo.count}
                </div>
                <ul style={{ margin: 0, paddingLeft: 14 }}>
                  {uploadInfo.names.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* FILTERS */}
          <h4 style={{ margin: "0 0 2px", fontSize: "0.84rem" }}>Filters</h4>

          {/* Row 1: Market + Grid ID */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 6,
              fontSize: "0.78rem",
            }}
          >
            {/* Market filter with type-ahead search */}
            <div className="form-group" style={{ position: "relative" }}>
              <label style={{ fontSize: "0.76rem" }}>Market</label>
              <input
                type="text"
                placeholder="Search or select market..."
                value={filterMarket}
                onChange={(e) => setFilterMarket(e.target.value)}
              />

              {filterMarket !== "" && (
                <div
                  style={{
                    position: "absolute",
                    top: 56,
                    left: 0,
                    right: 0,
                    background: "rgba(15,23,42,0.96)",
                    border: "1px solid rgba(55,65,81,0.9)",
                    borderRadius: 10,
                    maxHeight: 140,
                    overflowY: "auto",
                    zIndex: 1000,
                    padding: 4,
                  }}
                >
                  <div
                    style={{
                      padding: "4px 6px",
                      cursor: "pointer",
                      borderBottom: "1px solid rgba(55,65,81,0.45)",
                      fontSize: "0.76rem",
                    }}
                    onClick={() => setFilterMarket("")}
                  >
                    Show ALL markets
                  </div>

                  {uniqueMarkets
                    .filter((m) =>
                      m.toLowerCase().includes(filterMarket.toLowerCase())
                    )
                    .map((m) => (
                      <div
                        key={m}
                        style={{
                          padding: "4px 6px",
                          cursor: "pointer",
                          fontSize: "0.76rem",
                        }}
                        onClick={() => setFilterMarket(m)}
                      >
                        {m}
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Grid ID search */}
            <div className="form-group">
              <label style={{ fontSize: "0.76rem" }}>Grid ID (search)</label>
              <input
                type="text"
                placeholder="Type grid_id..."
                value={filterGridId}
                onChange={(e) => setFilterGridId(e.target.value)}
              />
              {gridIdSuggestions.length > 0 && (
                <div
                  style={{
                    marginTop: 2,
                    background: "rgba(15,23,42,0.95)",
                    borderRadius: 8,
                    border: "1px solid rgba(55,65,81,0.9)",
                    maxHeight: 80,
                    overflowY: "auto",
                    padding: "3px 5px",
                  }}
                >
                  {gridIdSuggestions.map((g) => (
                    <div
                      key={g.id}
                      style={{
                        padding: "2px 4px",
                        cursor: "pointer",
                        fontSize: "0.72rem",
                      }}
                      onClick={() => handleUseGridIdSuggestion(g.grid_id)}
                    >
                      {g.grid_id}{" "}
                      <span style={{ opacity: 0.6 }}>({g.market})</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Row 2: Project + Vendor */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 6,
              fontSize: "0.78rem",
              marginTop: 4,
            }}
          >
            {/* Project filter */}
            <div className="form-group" style={{ position: "relative" }}>
              <label style={{ fontSize: "0.76rem" }}>Project</label>
              <input
                type="text"
                placeholder="Search or select project..."
                value={projectSearch}
                onChange={(e) => {
                  setProjectSearch(e.target.value);
                }}
              />
              {projectSearch !== "" && (
                <div
                  style={{
                    position: "absolute",
                    top: 56,
                    left: 0,
                    right: 0,
                    background: "rgba(15,23,42,0.96)",
                    border: "1px solid rgba(55,65,81,0.9)",
                    borderRadius: 10,
                    maxHeight: 140,
                    overflowY: "auto",
                    zIndex: 1000,
                    padding: 4,
                  }}
                >
                  <div
                    style={{
                      padding: "4px 6px",
                      cursor: "pointer",
                      borderBottom: "1px solid rgba(55,65,81,0.45)",
                      fontSize: "0.76rem",
                    }}
                    onClick={() => handleProjectSelect(null)}
                  >
                    Show ALL projects
                  </div>
                  {projects
                    .filter((p) =>
                      p.name
                        ?.toLowerCase()
                        .includes(projectSearch.toLowerCase())
                    )
                    .map((p) => (
                      <div
                        key={p.id}
                        style={{
                          padding: "4px 6px",
                          cursor: "pointer",
                          fontSize: "0.76rem",
                        }}
                        onClick={() => handleProjectSelect(p)}
                      >
                        {p.name}
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Vendor filter */}
            <div className="form-group" style={{ position: "relative" }}>
              <label style={{ fontSize: "0.76rem" }}>Vendor</label>
              <input
                type="text"
                placeholder="Search or select vendor..."
                value={vendorSearch}
                onChange={(e) => {
                  setVendorSearch(e.target.value);
                }}
              />
              {vendorSearch !== "" && (
                <div
                  style={{
                    position: "absolute",
                    top: 56,
                    left: 0,
                    right: 0,
                    background: "rgba(15,23,42,0.96)",
                    border: "1px solid rgba(55,65,81,0.9)",
                    borderRadius: 10,
                    maxHeight: 140,
                    overflowY: "auto",
                    zIndex: 1000,
                    padding: 4,
                  }}
                >
                  <div
                    style={{
                      padding: "4px 6px",
                      cursor: "pointer",
                      borderBottom: "1px solid rgba(55,65,81,0.45)",
                      fontSize: "0.76rem",
                    }}
                    onClick={() => handleVendorSelect(null)}
                  >
                    Show ALL vendors
                  </div>
                  {vendors
                    .filter((v) =>
                      v.name
                        ?.toLowerCase()
                        .includes(vendorSearch.toLowerCase())
                    )
                    .map((v) => (
                      <div
                        key={v.id}
                        style={{
                          padding: "4px 6px",
                          cursor: "pointer",
                          fontSize: "0.76rem",
                        }}
                        onClick={() => handleVendorSelect(v)}
                      >
                        {v.name}
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>

          {/* Frame chips */}
          <div className="form-group">
            <label style={{ fontSize: "0.76rem" }}>Frame (multi-select)</label>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 5,
              }}
            >
              {uniqueFrames.length === 0 && (
                <span style={{ fontSize: "0.74rem", color: "var(--text-soft)" }}>
                  No frame values found.
                </span>
              )}
              {uniqueFrames.map((fr) => {
                const active = selectedFrames.includes(fr);
                return (
                  <button
                    key={fr}
                    type="button"
                    onClick={() => toggleFrameChip(fr)}
                    style={{
                      borderRadius: 999,
                      border: active
                        ? "1px solid rgba(34,197,94,0.8)"
                        : "1px solid rgba(55,65,81,0.9)",
                      padding: "2px 7px",
                      fontSize: "0.72rem",
                      background: active
                        ? "rgba(34,197,94,0.25)"
                        : "rgba(15,23,42,0.95)",
                      cursor: "pointer",
                    }}
                  >
                    {fr || "(empty)"}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Advanced numeric filters */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 6,
              fontSize: "0.78rem",
            }}
          >
            <div className="form-group">
              <label style={{ fontSize: "0.76rem" }}>Population min</label>
              <input
                type="number"
                value={popMin}
                onChange={(e) => setPopMin(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label style={{ fontSize: "0.76rem" }}>Population max</label>
              <input
                type="number"
                value={popMax}
                onChange={(e) => setPopMax(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label style={{ fontSize: "0.76rem" }}>Area min</label>
              <input
                type="number"
                value={areaMin}
                onChange={(e) => setAreaMin(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label style={{ fontSize: "0.76rem" }}>Area max</label>
              <input
                type="number"
                value={areaMax}
                onChange={(e) => setAreaMax(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label style={{ fontSize: "0.76rem" }}>Road (m) min</label>
              <input
                type="number"
                value={roadMin}
                onChange={(e) => setRoadMin(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label style={{ fontSize: "0.76rem" }}>Road (m) max</label>
              <input
                type="number"
                value={roadMax}
                onChange={(e) => setRoadMax(e.target.value)}
              />
            </div>
          </div>

          {/* Actions: clear + export */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 6,
              marginTop: 2,
            }}
          >
            <button
              type="button"
              className="btn-ghost"
              onClick={clearFilters}
              style={{ fontSize: "0.76rem", padding: "4px 9px" }}
            >
              Clear filters
            </button>

            <div style={{ display: "flex", gap: 5 }}>
              <button
                type="button"
                className="btn-ghost"
                onClick={handleExportGeoJSON}
                style={{ fontSize: "0.76rem", padding: "4px 9px" }}
              >
                Export GeoJSON
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={handleExportKml}
                style={{ fontSize: "0.76rem", padding: "4px 9px" }}
              >
                Export KML
              </button>
            </div>
          </div>

          {/* Grid list */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              height: "100%",
              minHeight: 0,
              borderRadius: 10,
              padding: 6,
              background: "rgba(15,23,42,0.45)",
              border: "1px solid rgba(55,65,81,0.45)",
              marginTop: 2,
            }}
          >
            <div
              style={{
                fontSize: "0.74rem",
                color: "var(--text-soft)",
                marginBottom: 3,
              }}
            >
              Showing {filteredGrids.length} of {grids.length} grids
              {loadingGeometry && (
                <span style={{ marginLeft: 6, opacity: 0.7 }}>
                  • Loading map geometry…
                </span>
              )}
            </div>

            {loading && (
              <div
                style={{
                  fontSize: "0.76rem",
                  color: "var(--text-soft)",
                  padding: "3px 2px",
                }}
              >
                Loading grids from Supabase…
              </div>
            )}

            {!loading && errorMsg && (
              <div
                style={{
                  fontSize: "0.74rem",
                  color: "#f97373",
                  padding: "3px 2px",
                }}
              >
                Error loading grids: {errorMsg}
              </div>
            )}

            {!loading && !errorMsg && filteredGrids.length === 0 && (
              <div
                style={{
                  fontSize: "0.74rem",
                  color: "var(--text-soft)",
                  padding: "3px 2px",
                }}
              >
                No grids match the current filters.
              </div>
            )}

            {!loading && !errorMsg && filteredGrids.length > 0 && (
              <ul
                className="list-muted"
                style={{
                  overflowY: "auto",
                  flex: 1,
                  minHeight: 0,
                  paddingRight: 5,
                  margin: 0,
                }}
              >
                {filteredGrids.map((grid) => (
                  <li
                    key={grid.id}
                    onClick={() => handleGridSelect(grid)}
                    style={{
                      padding: "4px 7px",
                      cursor: "pointer",
                      borderRadius: 7,
                      background:
                        selectedGrid && selectedGrid.id === grid.id
                          ? "rgba(34,197,94,0.25)"
                          : "transparent",
                      border:
                        selectedGrid && selectedGrid.id === grid.id
                          ? "1px solid rgba(34,197,94,0.6)"
                          : "1px solid transparent",
                      marginBottom: 3,
                      fontSize: "0.76rem",
                    }}
                  >
                    <strong>{grid.label}</strong>
                    <span style={{ marginLeft: 5, opacity: 0.65 }}>
                      • Pop: {grid.population ?? "—"} • Area:{" "}
                      {grid.area ?? "—"} • Road: {grid.road_meters ?? "—"}
                    </span>
                    <br />
                    <span style={{ fontSize: "0.7rem", opacity: 0.7 }}>
                      Project:{" "}
                      {grid.project_id
                        ? projectMap[grid.project_id] || grid.project_id
                        : "—"}
                      {"  "}• Vendor:{" "}
                      {grid.vendor_id
                        ? vendorMap[grid.vendor_id] || grid.vendor_id
                        : "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* RIGHT PANEL – MAP VIEWER */}
      <div className="card map-card">
        <div className="card-header">
          <h2>Grid Map Viewer</h2>
          <p style={{ fontSize: "0.78rem" }}>
            All filtered grids are drawn when geometry is loaded. Clicking a
            grid in the list will auto-zoom to that polygon.
          </p>
        </div>

        <div className="card-body" style={{ padding: 6 }}>
			<div style={{ borderRadius: 18, overflow: "hidden", height: "100%" }}>
			<UnifiedMap center={[39.5, -98.35]} zoom={4}>
				  <GridPolygonsLayer
					grids={gridsWithGeometry}
					selectedId={selectedGrid?.id ?? null}
					zoomTargetFeature={zoomTargetFeature}
					onZoomComplete={() => setZoomTargetId(null)}
				  />
				</UnifiedMap>
			</div>
		</div>

      </div>
    </div>
  );
}

export default ImportGridPage;
