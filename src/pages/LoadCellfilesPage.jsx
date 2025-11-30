import React, { useState, useMemo } from "react";
import BaseMap from "../map/BaseMap.jsx";
import { CircleMarker, Tooltip, Polygon } from "react-leaflet";
import "./PageCommon.css";

const ACCEPTED_TYPES = [".csv", ".txt", ".xlsx", ".xls", ".geojson"];

// Approximate band buckets derived from ARFCN.
// You can refine to exact band rules later.
function deriveBandFromArfcn(arfcnRaw, systemRaw) {
  const arf = Number(arfcnRaw);
  const system = String(systemRaw || "").toUpperCase();

  if (Number.isNaN(arf)) return "";

  if (system === "LTE") {
    if (arf >= 0 && arf <= 599) return "LTE (ARFCN 0–599)";
    if (arf <= 1199) return "LTE (ARFCN 600–1199)";
    if (arf <= 1949) return "LTE (ARFCN 1200–1949)";
    if (arf <= 3799) return "LTE (ARFCN 1950–3799)";
    return "LTE (other)";
  }

  if (system === "NR" || system === "5G") {
    if (arf < 600000) return "NR sub-6";
    return "NR mmWave";
  }

  return "";
}

// Build a small sector wedge given center + azimuth + beamwidth
function computeSectorPolygon(lat, lon, dirDeg, beamwidthDeg, radiusKm = 0.5) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;

  const latRad = toRad(lat);
  const lonRad = toRad(lon);
  const half = beamwidthDeg / 2;
  const bearings = [dirDeg - half, dirDeg + half].map(toRad);

  const points = [[lat, lon]];

  for (const br of bearings) {
    const dByR = radiusKm / R;

    const lat2 = Math.asin(
      Math.sin(latRad) * Math.cos(dByR) +
        Math.cos(latRad) * Math.sin(dByR) * Math.cos(br)
    );

    const lon2 =
      lonRad +
      Math.atan2(
        Math.sin(br) * Math.sin(dByR) * Math.cos(latRad),
        Math.cos(dByR) - Math.sin(latRad) * Math.sin(lat2)
      );

    points.push([toDeg(lat2), toDeg(lon2)]);
  }

  return points;
}

export default function LoadCellfilesPage() {
  const [rawRows, setRawRows] = useState([]);
  const [filters, setFilters] = useState({
    system: "",
    band: "",
    pci: "",
    search: "",
  });

  const handleFilesSelected = async (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;

    const allRows = [];

    for (const file of files) {
      const ext = file.name.toLowerCase().split(".").pop();

      if (ext === "csv" || ext === "txt") {
        const rows = await parseCsvFile(file);
        allRows.push(...rows);
      } else if (ext === "geojson") {
        const rows = await parseGeoJsonFile(file);
        allRows.push(...rows);
      } else if (ext === "xlsx" || ext === "xls") {
        console.warn("XLSX/XLS parsing not implemented yet. Skipping:", file.name);
      }
    }

    setRawRows(allRows);
  };

  const parseCsvFile = (file) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const text = reader.result;
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (!lines.length) return resolve([]);

        const header = lines[0].split(",").map((h) => h.trim());
        const rows = lines.slice(1).map((line) => {
          const parts = line.split(",");
          const obj = {};
          header.forEach((h, idx) => {
            obj[h] = parts[idx]?.trim();
          });
          return obj;
        });
        resolve(rows);
      };
      reader.readAsText(file);
    });
  };

  const parseGeoJsonFile = (file) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const geojson = JSON.parse(reader.result);
          const features = geojson.features || [];
          const rows = features
            .filter((f) => f.geometry && f.geometry.type === "Point")
            .map((f) => {
              const [lon, lat] = f.geometry.coordinates;
              return {
                SYSTEM: f.properties?.SYSTEM || f.properties?.System || "",
                Site: f.properties?.Site || f.properties?.NAME || "",
                LON: lon,
                LAT: lat,
                DIR: f.properties?.DIR || "",
                CELL_ID: f.properties?.CELL_ID || "",
                PCI: f.properties?.PCI || "",
                LAC: f.properties?.LAC || "",
                ARFCN: f.properties?.ARFCN || "",
                MCC: f.properties?.MCC || "",
                MNC: f.properties?.MNC || "",
                ANT_BW: f.properties?.ANT_BW || "",
              };
            });
          resolve(rows);
        } catch (e) {
          console.error("Invalid GeoJSON", e);
          resolve([]);
        }
      };
      reader.readAsText(file);
    });
  };

  const handleFilterChange = (field, value) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
  };

  const enrichedRows = useMemo(
    () =>
      rawRows.map((row) => {
        const lat = Number(row.LAT);
        const lon = Number(row.LON);
        const system = row.SYSTEM || row.System || row.system || "";
        const bandLabel = deriveBandFromArfcn(row.ARFCN, system);
        return {
          ...row,
          __lat: lat,
          __lon: lon,
          __system: system,
          __band: bandLabel,
        };
      }),
    [rawRows]
  );

  const filteredRows = useMemo(
    () =>
      enrichedRows.filter((row) => {
        const systemOk = filters.system
          ? String(row.__system).toLowerCase() ===
            filters.system.toLowerCase()
          : true;

        const bandOk = filters.band
          ? String(row.__band).toLowerCase() === filters.band.toLowerCase()
          : true;

        const pciOk = filters.pci
          ? String(row.PCI || "") === String(filters.pci)
          : true;

        const search = filters.search.trim().toLowerCase();
        const searchOk = search
          ? [
              row.Site,
              row.CELL_ID,
              row.PCI,
              row.LAC,
              row.ARFCN,
              row.MCC,
              row.MNC,
            ]
              .filter(Boolean)
              .some((v) => String(v).toLowerCase().includes(search))
          : true;

        return systemOk && bandOk && pciOk && searchOk;
      }),
    [enrichedRows, filters]
  );

  const uniqueSystems = useMemo(
    () =>
      Array.from(
        new Set(enrichedRows.map((r) => r.__system).filter(Boolean))
      ).sort(),
    [enrichedRows]
  );

  const uniqueBands = useMemo(
    () =>
      Array.from(
        new Set(enrichedRows.map((r) => r.__band).filter(Boolean))
      ).sort(),
    [enrichedRows]
  );

  const uniquePcis = useMemo(
    () =>
      Array.from(new Set(enrichedRows.map((r) => r.PCI).filter(Boolean))).sort(
        (a, b) => Number(a) - Number(b)
      ),
    [enrichedRows]
  );

  const getMarkerColor = (bandLabel) => {
    const b = String(bandLabel || "").toLowerCase();
    if (!b) return "#e5e7eb";
    if (b.includes("0–599")) return "#22c55e";
    if (b.includes("600–1199")) return "#38bdf8";
    if (b.includes("1200–1949")) return "#a855f7";
    if (b.includes("1950–3799")) return "#f97316";
    if (b.includes("nr sub-6")) return "#0ea5e9";
    if (b.includes("nr mmwave")) return "#f97316";
    return "#eab308";
  };

  const center = useMemo(() => {
    if (!filteredRows.length) return [39.5, -98.35];
    const latVals = filteredRows
      .map((r) => r.__lat)
      .filter((n) => !Number.isNaN(n));
    const lonVals = filteredRows
      .map((r) => r.__lon)
      .filter((n) => !Number.isNaN(n));
    if (!latVals.length || !lonVals.length) return [39.5, -98.35];
    const latAvg = latVals.reduce((a, b) => a + b, 0) / latVals.length;
    const lonAvg = lonVals.reduce((a, b) => a + b, 0) / lonVals.length;
    return [latAvg, lonAvg];
  }, [filteredRows]);

  return (
    <div className="page-grid">
      {/* Left card: upload + filters + table */}
      <div className="card stretch-card">
        <div className="card-header card-header-row">
          <div>
            <h2>Load Cellfiles</h2>
            <p>
              Upload cell definition files, filter by system/band/PCI, and preview
              the site list.
            </p>
          </div>
          <div>
            <label className="btn-primary" style={{ cursor: "pointer" }}>
              <input
                type="file"
                accept={ACCEPTED_TYPES.join(",")}
                multiple
                style={{ display: "none" }}
                onChange={handleFilesSelected}
              />
            </label>
          </div>
        </div>

        <div className="card-body">
          {/* Filters */}
          <div
            className="side-panel"
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              gap: 10,
              marginBottom: 10,
            }}
          >
            <div className="form-group">
              <label>System / Technology</label>
              <select
                value={filters.system}
                onChange={(e) => handleFilterChange("system", e.target.value)}
              >
                <option value="">All</option>
                {uniqueSystems.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Band (from ARFCN)</label>
              <select
                value={filters.band}
                onChange={(e) => handleFilterChange("band", e.target.value)}
              >
                <option value="">All</option>
                {uniqueBands.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>PCI</label>
              <select
                value={filters.pci}
                onChange={(e) => handleFilterChange("pci", e.target.value)}
              >
                <option value="">All</option>
                {uniquePcis.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Search</label>
              <input
                type="text"
                placeholder="Site / Cell / ARFCN / LAC / MCC-MNC…"
                value={filters.search}
                onChange={(e) => handleFilterChange("search", e.target.value)}
              />
            </div>
          </div>

          {/* Table */}
          <div
            style={{
              borderRadius: 18,
              border: "1px solid rgba(55,65,81,0.9)",
              overflow: "hidden",
              maxHeight: 280,
              overflowY: "auto",
            }}
          >
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "0.78rem",
              }}
            >
              <thead
                style={{
                  position: "sticky",
                  top: 0,
                  background: "#020617",
                  zIndex: 1,
                }}
              >
                <tr>
                  <th className="table-header-cell">System</th>
                  <th className="table-header-cell">Site</th>
                  <th className="table-header-cell">Cell ID</th>
                  <th className="table-header-cell">PCI</th>
                  <th className="table-header-cell">Band</th>
                  <th className="table-header-cell">ARFCN</th>
                  <th className="table-header-cell">DIR</th>
                  <th className="table-header-cell">ANT_BW</th>
                  <th className="table-header-cell">LAC</th>
                  <th className="table-header-cell">MCC</th>
                  <th className="table-header-cell">MNC</th>
                  <th className="table-header-cell">LAT</th>
                  <th className="table-header-cell">LON</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, idx) => (
                  <tr key={idx} className="table-row">
                    <td>{row.__system}</td>
                    <td>{row.Site}</td>
                    <td>{row.CELL_ID}</td>
                    <td>{row.PCI}</td>
                    <td>{row.__band}</td>
                    <td>{row.ARFCN}</td>
                    <td>{row.DIR}</td>
                    <td>{row.ANT_BW}</td>
                    <td>{row.LAC}</td>
                    <td>{row.MCC}</td>
                    <td>{row.MNC}</td>
                    <td>{row.LAT}</td>
                    <td>{row.LON}</td>
                  </tr>
                ))}
                {!filteredRows.length && (
                  <tr>
                    <td colSpan={13} style={{ textAlign: "center", padding: 10 }}>
                      {rawRows.length
                        ? "No rows match the active filters."
                        : "No data loaded. Upload cellfiles to see rows."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div
            style={{
              marginTop: 6,
              fontSize: "0.75rem",
              color: "var(--text-soft)",
              display: "flex",
              justifyContent: "space-between",
            }}
          >
            <span>Total rows: {rawRows.length}</span>
            <span>Showing: {filteredRows.length}</span>
          </div>
        </div>
      </div>

      {/* Right card: map */}
      <div className="card map-card">
        <div className="card-header">
          <h2>Cell Map Preview</h2>
          <p style={{ marginTop: 4, fontSize: "0.8rem", color: "var(--text-soft)" }}>
            Cells are color-coded by derived band, sectors drawn using DIR &amp; ANT_BW.
          </p>
        </div>
        <div className="card-body" style={{ padding: 8 }}>
          <div style={{ borderRadius: 18, overflow: "hidden", height: "100%" }}>
            <BaseMap center={center} zoom={filteredRows.length ? 11 : 4}>
              {filteredRows.map((row, idx) => {
                const lat = row.__lat;
                const lon = row.__lon;
                if (Number.isNaN(lat) || Number.isNaN(lon)) return null;

                const color = getMarkerColor(row.__band);
                const dir = Number(row.DIR);
                const bw = Number(row.ANT_BW);
                const showSector =
                  !Number.isNaN(dir) && !Number.isNaN(bw) && bw > 0;

                let sectorPolygon = null;
                if (showSector) {
                  const pts = computeSectorPolygon(lat, lon, dir, bw, 0.5);
                  sectorPolygon = (
                    <Polygon
                      key={`poly-${idx}`}
                      positions={pts}
                      pathOptions={{
                        color,
                        fillColor: color,
                        opacity: 0.8,
                        fillOpacity: 0.12,
                        weight: 1,
                      }}
                    />
                  );
                }

                return (
                  <React.Fragment key={`cell-${idx}`}>
                    {sectorPolygon}
                    <CircleMarker
                      center={[lat, lon]}
                      radius={5}
                      pathOptions={{
                        color,
                        fillColor: color,
                        fillOpacity: 0.9,
                      }}
                    >
                      <Tooltip>
                        <div style={{ fontSize: "0.75rem" }}>
                          <div>
                            <strong>{row.Site || "Site"}</strong>
                          </div>
                          {row.__system && (
                            <div>System: {row.__system}</div>
                          )}
                          {row.CELL_ID && (
                            <div>Cell ID: {row.CELL_ID}</div>
                          )}
                          {row.__band && <div>Band: {row.__band}</div>}
                          {row.ARFCN && <div>ARFCN: {row.ARFCN}</div>}
                          {row.PCI && <div>PCI: {row.PCI}</div>}
                          {row.DIR && <div>DIR: {row.DIR}°</div>}
                          {row.ANT_BW && <div>BW: {row.ANT_BW}°</div>}
                          <div>
                            ({row.LAT}, {row.LON})
                          </div>
                        </div>
                      </Tooltip>
                    </CircleMarker>
                  </React.Fragment>
                );
              })}
            </BaseMap>
          </div>
        </div>
      </div>
    </div>
  );
}
