import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet-draw/dist/leaflet.draw.css";
import "leaflet-draw";

export default function GridCreator() {
  const mapRef = useRef(null);
  const drawnItemsRef = useRef(null);
  const [market, setMarket] = useState("");
  const [number, setNumber] = useState("");
  const [gridId, setGridId] = useState("");
  const [savedGrids, setSavedGrids] = useState([]);

  useEffect(() => {
    if (mapRef.current) return;

    const map = L.map("gridCreatorMap", {
      center: [64.8, -147.7], // Alaska center-ish
      zoom: 5,
    });
    mapRef.current = map;

    // Base layers
    const baseLayers = {
      Street: L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        { maxZoom: 19 }
      ),
      Satellite: L.tileLayer(
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        { maxZoom: 19 }
      ),
      Topo: L.tileLayer(
        "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
        { maxZoom: 17 }
      ),
    };

    baseLayers.Street.addTo(map);
    L.control.layers(baseLayers).addTo(map);

    const drawnItems = new L.FeatureGroup();
    drawnItemsRef.current = drawnItems;
    map.addLayer(drawnItems);

    const drawControl = new L.Control.Draw({
      edit: {
        featureGroup: drawnItems,
      },
      draw: {
        polygon: true,
        rectangle: true,
        circle: true,
        polyline: false,
        marker: false,
        circlemarker: false,
      },
    });

    map.addControl(drawControl);

    map.on(L.Draw.Event.CREATED, (e) => {
      // Only allow one grid shape at a time
      drawnItems.clearLayers();
      drawnItems.addLayer(e.layer);
    });

    map.on(L.Draw.Event.DELETED, () => {
      // nothing special for now
    });
  }, []);

  const handleSaveGrid = () => {
    if (!drawnItemsRef.current || Object.keys(drawnItemsRef.current._layers).length === 0) {
      alert("Please draw a grid shape on the map first.");
      return;
    }
    if (!market.trim() || !number.trim() || !gridId.trim()) {
      alert("Please fill Market, Number and Grid ID.");
      return;
    }

    // Take the first (only) drawn layer
    const layer = Object.values(drawnItemsRef.current._layers)[0];
    const geojson = layer.toGeoJSON();

    const newGrid = {
      id: Date.now(),
      market: market.trim(),
      number: number.trim(),
      gridId: gridId.trim(),
      geometry: geojson.geometry,
    };

    setSavedGrids((prev) => [...prev, newGrid]);

    // In the future: send this to Supabase / API here.

    alert(
      `Grid saved:\nMarket: ${newGrid.market}\nNumber: ${newGrid.number}\nGrid ID: ${newGrid.gridId}\n\n(We will connect this to database in next phase.)`
    );

    // Clear drawing for next grid
    drawnItemsRef.current.clearLayers();
    setNumber("");
    setGridId("");
  };

  const zoomToGrid = (grid) => {
    if (!mapRef.current) return;
    const layer = L.geoJSON(grid.geometry);
    mapRef.current.fitBounds(layer.getBounds(), { padding: [30, 30] });
  };

  return (
    <div style={{ display: "flex", height: "100%" }}>
      {/* LEFT PANEL – form and saved grids */}
      <div
        style={{
          width: "320px",
          padding: "16px",
          background: "#f9fafb",
          borderRight: "1px solid #e5e7eb",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <section
          style={{
            background: "#ffffff",
            padding: "12px 14px",
            borderRadius: "10px",
            boxShadow: "0 1px 4px rgba(0,0,0,0.05)",
          }}
        >
          <h3
            style={{
              margin: "0 0 6px 0",
              fontSize: "1rem",
              color: "#111827",
            }}
          >
            Grid Creator
          </h3>
          <p
            style={{
              margin: "0 0 10px 0",
              fontSize: "0.85rem",
              color: "#6b7280",
            }}
          >
            Draw a grid on the map (rectangle, polygon, circle). Then enter the
            details below and click <b>Save Grid</b>.
          </p>

          <div style={{ marginBottom: "8px" }}>
            <div
              style={{
                fontSize: "0.8rem",
                color: "#4b5563",
                marginBottom: "3px",
              }}
            >
              Market
            </div>
            <input
              type="text"
              value={market}
              onChange={(e) => setMarket(e.target.value)}
              placeholder="e.g. Anchorage"
              style={{
                width: "100%",
                padding: "6px 8px",
                borderRadius: "6px",
                border: "1px solid #d1d5db",
                fontSize: "0.85rem",
              }}
            />
          </div>

          <div style={{ marginBottom: "8px" }}>
            <div
              style={{
                fontSize: "0.8rem",
                color: "#4b5563",
                marginBottom: "3px",
              }}
            >
              Grid Number
            </div>
            <input
              type="number"
              value={number}
              onChange={(e) => setNumber(e.target.value)}
              placeholder="e.g. 40"
              style={{
                width: "100%",
                padding: "6px 8px",
                borderRadius: "6px",
                border: "1px solid #d1d5db",
                fontSize: "0.85rem",
              }}
            />
          </div>

          <div style={{ marginBottom: "10px" }}>
            <div
              style={{
                fontSize: "0.8rem",
                color: "#4b5563",
                marginBottom: "3px",
              }}
            >
              Grid ID
            </div>
            <input
              type="text"
              value={gridId}
              onChange={(e) => setGridId(e.target.value)}
              placeholder="e.g. G24350780"
              style={{
                width: "100%",
                padding: "6px 8px",
                borderRadius: "6px",
                border: "1px solid #d1d5db",
                fontSize: "0.85rem",
              }}
            />
          </div>

          <button
            type="button"
            onClick={handleSaveGrid}
            style={{
              width: "100%",
              padding: "8px 10px",
              borderRadius: "999px",
              border: "none",
              background: "#00b8a9",
              color: "#ffffff",
              fontSize: "0.9rem",
              cursor: "pointer",
            }}
          >
            Save Grid
          </button>
        </section>

        {/* Saved grids list */}
        <section
          style={{
            background: "#ffffff",
            padding: "12px 14px",
            borderRadius: "10px",
            boxShadow: "0 1px 4px rgba(0,0,0,0.05)",
            flexGrow: 1,
            overflowY: "auto",
          }}
        >
          <h4
            style={{
              margin: "0 0 6px 0",
              fontSize: "0.95rem",
              color: "#111827",
            }}
          >
            Saved Grids ({savedGrids.length})
          </h4>
          {savedGrids.length === 0 ? (
            <div
              style={{
                fontSize: "0.8rem",
                color: "#6b7280",
              }}
            >
              No grids saved yet. Draw a grid and click <b>Save Grid</b>.
            </div>
          ) : (
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: "0.8rem",
              }}
            >
              <thead>
                <tr>
                  <th
                    style={{
                      textAlign: "left",
                      padding: "4px 2px",
                      borderBottom: "1px solid #e5e7eb",
                    }}
                  >
                    Market
                  </th>
                  <th
                    style={{
                      textAlign: "left",
                      padding: "4px 2px",
                      borderBottom: "1px solid #e5e7eb",
                    }}
                  >
                    No.
                  </th>
                  <th
                    style={{
                      textAlign: "left",
                      padding: "4px 2px",
                      borderBottom: "1px solid #e5e7eb",
                    }}
                  >
                    Grid ID
                  </th>
                  <th
                    style={{
                      textAlign: "left",
                      padding: "4px 2px",
                      borderBottom: "1px solid #e5e7eb",
                    }}
                  >
                    Map
                  </th>
                </tr>
              </thead>
              <tbody>
                {savedGrids.map((g) => (
                  <tr key={g.id}>
                    <td style={{ padding: "4px 2px" }}>{g.market}</td>
                    <td style={{ padding: "4px 2px" }}>{g.number}</td>
                    <td style={{ padding: "4px 2px" }}>{g.gridId}</td>
                    <td style={{ padding: "4px 2px" }}>
                      <button
                        type="button"
                        onClick={() => zoomToGrid(g)}
                        style={{
                          padding: "2px 6px",
                          borderRadius: "999px",
                          border: "none",
                          background: "#e0f7f5",
                          color: "#00796b",
                          cursor: "pointer",
                          fontSize: "0.75rem",
                        }}
                      >
                        Zoom
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      {/* MAP */}
      <div
        id="gridCreatorMap"
        style={{ flexGrow: 1, height: "100%", width: "100%" }}
      ></div>
    </div>
  );
}
