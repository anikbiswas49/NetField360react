import React, { useState, useRef } from "react";
import UnifiedMap from "../map/UnifiedMap.jsx";
import "./PageCommon.css";

export default function CreateGridPage() {
  const [shapeGeoJSON, setShapeGeoJSON] = useState(null);
  const clearRef = useRef(null);
  const mapRef = useRef(null);

  // Geocoding + move map
  async function searchLocation(value) {
    if (!value || !mapRef.current) return;

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
        value
      )}`;
      const res = await fetch(url);
      const data = await res.json();

      if (data.length > 0) {
        const lat = parseFloat(data[0].lat);
        const lon = parseFloat(data[0].lon);
        mapRef.current.setView([lat, lon], 14);
      } else {
        alert("Location not found.");
      }
    } catch (err) {
      console.error("Search error:", err);
    }
  }

  return (
    <div className="page-grid">
      <div className="card stretch-card">
        <div className="card-header card-header-row">
          <div>
            <h2>Create Grid</h2>
            <p>Search a location, draw grids, and save them with IDs.</p>
          </div>

          <div className="search-group">
            <input
              type="text"
              placeholder="Search location (city, address, coordinates)…"
              className="search-input"
              id="searchBox"
              onKeyDown={(e) => {
                if (e.key === "Enter") searchLocation(e.target.value);
              }}
            />

            <button
              className="btn-primary"
              onClick={() => {
                const value = document.getElementById("searchBox").value;
                searchLocation(value);
              }}
            >
              Search
            </button>
          </div>
        </div>

        <div className="card-body card-body-split">
          {/* MAP PANEL */}
          <div className="map-panel">
            <div className="toolbar">
              <span className="toolbar-title">Draw tools</span>
              <div className="toolbar-buttons">
                <button
                  className="btn-ghost"
                  onClick={() => clearRef.current && clearRef.current()}
                >
                  Clear
                </button>
              </div>
            </div>

            <div
              style={{
                borderRadius: 18,
                overflow: "hidden",
                border: "1px solid rgba(55,65,81,0.9)",
                height: "100%",
              }}
            >
              <UnifiedMap
                center={[61.2181, -149.9003]}
                zoom={11}
                enableDrawing={true}
                onShapeCreated={(geo) => {
                  setShapeGeoJSON(geo);
                }}
                onProvideClear={(clearFn) => {
                  clearRef.current = clearFn;
                }}
                onMapReady={(map) => {
                  mapRef.current = map;
                }}
              />
            </div>
          </div>

          {/* SIDE PANEL */}
          <div className="side-panel">
            <h3>Grid Details</h3>

            <div className="form-group">
              <label>Market</label>
              <input type="text" placeholder="Anchorage, AK" />
            </div>

            <div className="form-group-inline">
              <div className="form-group">
                <label>Grid ID</label>
                <input type="text" placeholder="ANC_GRID_001" />
              </div>
              <div className="form-group">
                <label>Number</label>
                <input type="number" min="1" placeholder="1" />
              </div>
            </div>

            <div className="form-group">
              <label>Description</label>
              <textarea rows={3} placeholder="Notes…" />
            </div>

            <button
              className="btn-primary full-width"
              onClick={() => {
                console.log("Saving Grid:", shapeGeoJSON);
                alert(
                  "Grid saved (console log) — next step is Supabase integration."
                );
              }}
            >
              Save Grid
            </button>

            <div className="divider" />

            <h4>Recent Grids</h4>
            <ul className="list-muted">
              <li>ANC_GRID_001 – Anchorage CBD</li>
              <li>ANC_GRID_002 – Airport Corridor</li>
              <li>FBX_GRID_007 – Fairbanks North</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
