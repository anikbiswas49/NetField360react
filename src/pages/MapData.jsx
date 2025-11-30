import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet-draw/dist/leaflet.draw.css";
import "leaflet-draw";

export default function MapData() {
  const [activeTab, setActiveTab] = useState("import"); // import | create | auto
  const [gridFiles, setGridFiles] = useState([]);
  const [savedGrids, setSavedGrids] = useState([]);

  const [market, setMarket] = useState("");
  const [number, setNumber] = useState("");
  const [gridId, setGridId] = useState("");

  const [searchQuery, setSearchQuery] = useState("");

  const mapRef = useRef(null);
  const drawnItemsRef = useRef(null);
  const drawControlRef = useRef(null);

  // --- init map once ---
  useEffect(() => {
    if (mapRef.current) return;

    const map = L.map("mapDataMap", {
      center: [64.8, -147.7],
      zoom: 5,
    });

    mapRef.current = map;

    const street = L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      { maxZoom: 19 }
    );
    const topo = L.tileLayer(
      "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
      { maxZoom: 17 }
    );
    const sat = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19 }
    );

    street.addTo(map);
    L.control.layers(
      {
        Street: street,
        Satellite: sat,
        Topo: topo,
      },
      {},
      { position: "topright" }
    ).addTo(map);

    const drawnItems = new L.FeatureGroup();
    drawnItemsRef.current = drawnItems;
    map.addLayer(drawnItems);

    // Handle draw created (we allow only one shape at a time)
    map.on(L.Draw.Event.CREATED, (e) => {
      if (!drawnItemsRef.current) return;
      drawnItemsRef.current.clearLayers();
      drawnItemsRef.current.addLayer(e.layer);
    });
  }, []);

  // --- toggle draw toolbar based on active tab ---
  useEffect(() => {
    if (!mapRef.current || !drawnItemsRef.current) return;

    if (activeTab === "create") {
      if (drawControlRef.current) return;

      const drawControl = new L.Control.Draw({
        edit: {
          featureGroup: drawnItemsRef.current,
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

      drawControlRef.current = drawControl;
      mapRef.current.addControl(drawControl);
    } else {
      if (drawControlRef.current) {
        mapRef.current.removeControl(drawControlRef.current);
        drawControlRef.current = null;
      }
      drawnItemsRef.current.clearLayers();
    }
  }, [activeTab]);

  // --- search on map ---
  const handleSearch = async () => {
    if (!mapRef.current) return;
    const q = searchQuery.trim();
    if (!q) return;

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
        q
      )}&limit=1`;
      const res = await fetch(url);
      const data = await res.json();
      if (data && data.length > 0) {
        const { lat, lon } = data[0];
        mapRef.current.setView([parseFloat(lat), parseFloat(lon)], 13);
      } else {
        alert("Location not found.");
      }
    } catch (err) {
      console.error("Search error:", err);
      alert("Search failed. Please try again.");
    }
  };

  // --- Import grid handler (placeholder) ---
  const handleGridFiles = (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setGridFiles(files);
    alert(
      "Grid import placeholder.\nSelected files:\n" +
        files.map((f) => f.name).join("\n")
    );
    e.target.value = "";
  };

  // --- Save grid from drawn shape ---
  const handleSaveGrid = () => {
    if (!drawnItemsRef.current || !mapRef.current) return;

    if (Object.keys(drawnItemsRef.current._layers).length === 0) {
      alert("Draw a grid on the map first.");
      return;
    }
    if (!market.trim() || !number.trim() || !gridId.trim()) {
      alert("Fill Market, Number and Grid ID.");
      return;
    }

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

    alert(
      `Grid saved:\nMarket: ${newGrid.market}\nNumber: ${newGrid.number}\nGrid ID: ${newGrid.gridId}\n\n(Next step will be saving to Supabase.)`
    );

    setNumber("");
    setGridId("");
    drawnItemsRef.current.clearLayers();
  };

  const zoomToGrid = (grid) => {
    if (!mapRef.current) return;
    const layer = L.geoJSON(grid.geometry);
    mapRef.current.fitBounds(layer.getBounds(), { padding: [30, 30] });
  };

  // --- Left panel content depending on tab ---
  const renderPanel = () => {
    const card = {
      background: "#ffffff",
      borderRadius: 12,
      padding: "14px 16px",
      boxShadow: "0 2px 7px rgba(15,23,42,0.05)",
      fontSize: "0.9rem",
      color: "#111827",
    };

    if (activeTab === "import") {
      return (
        <div style={card}>
          <h3 style={{ margin: 0, marginBottom: 6, fontSize: "1rem" }}>
            Import Grid
          </h3>
          <p style={{ margin: "0 0 10px 0", color: "#6b7280" }}>
            Import grid files in <b>KML</b> or <b>KMZ</b> format. Imported grids
            will be available for route planning and analysis.
          </p>
          <div style={{ marginBottom: 8 }}>
            <div
              style={{
                fontSize: "0.8rem",
                color: "#4b5563",
                marginBottom: 4,
              }}
            >
              Grid files (KML / KMZ)
            </div>
            <input
              type="file"
              multiple
              accept=".kml,.kmz"
              onChange={handleGridFiles}
              style={{ fontSize: "0.85rem" }}
            />
          </div>
          <div
            style={{
              marginTop: 10,
              fontSize: "0.8rem",
              color: "#6b7280",
            }}
          >
            Selected files:{" "}
            <b>{gridFiles.length === 0 ? "none" : gridFiles.length}</b>
          </div>
        </div>
      );
    }

    if (activeTab === "create") {
      return (
        <div style={{ ...card, display: "flex", flexDirection: "column", gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: "1rem" }}>Create Grid</h3>
          <p style={{ margin: 0, color: "#6b7280" }}>
            Use the draw tools on the map (top-left) to draw a rectangle,
            polygon or circle. Then fill the details and save the grid.
          </p>

          <div>
            <div
              style={{
                fontSize: "0.8rem",
                color: "#4b5563",
                marginBottom: 3,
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
                borderRadius: 6,
                border: "1px solid #d1d5db",
                fontSize: "0.85rem",
              }}
            />
          </div>

          <div>
            <div
              style={{
                fontSize: "0.8rem",
                color: "#4b5563",
                marginBottom: 3,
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
                borderRadius: 6,
                border: "1px solid #d1d5db",
                fontSize: "0.85rem",
              }}
            />
          </div>

          <div>
            <div
              style={{
                fontSize: "0.8rem",
                color: "#4b5563",
                marginBottom: 3,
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
                borderRadius: 6,
                border: "1px solid #d1d5db",
                fontSize: "0.85rem",
              }}
            />
          </div>

          <button
            type="button"
            onClick={handleSaveGrid}
            style={{
              marginTop: 4,
              width: "100%",
              padding: "8px 10px",
              borderRadius: 999,
              border: "none",
              background: "#22c55e",
              color: "#ffffff",
              fontSize: "0.9rem",
              cursor: "pointer",
            }}
          >
            Save Grid
          </button>

          <div
            style={{
              marginTop: 8,
              borderTop: "1px solid #e5e7eb",
              paddingTop: 6,
              fontSize: "0.8rem",
              maxHeight: 150,
              overflowY: "auto",
            }}
          >
            <div style={{ marginBottom: 4, fontWeight: 600 }}>Saved Grids</div>
            {savedGrids.length === 0 ? (
              <div style={{ color: "#6b7280" }}>
                No grids saved yet. Draw a grid and save it.
              </div>
            ) : (
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "0.78rem",
                }}
              >
                <thead>
                  <tr>
                    <th style={{ textAlign: "left", padding: "2px 0" }}>
                      Market
                    </th>
                    <th style={{ textAlign: "left", padding: "2px 0" }}>
                      No.
                    </th>
                    <th style={{ textAlign: "left", padding: "2px 0" }}>
                      Grid ID
                    </th>
                    <th style={{ textAlign: "left", padding: "2px 0" }}>
                      Map
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {savedGrids.map((g) => (
                    <tr key={g.id}>
                      <td style={{ padding: "2px 0" }}>{g.market}</td>
                      <td style={{ padding: "2px 0" }}>{g.number}</td>
                      <td style={{ padding: "2px 0" }}>{g.gridId}</td>
                      <td style={{ padding: "2px 0" }}>
                        <button
                          type="button"
                          onClick={() => zoomToGrid(g)}
                          style={{
                            padding: "2px 6px",
                            borderRadius: 999,
                            border: "none",
                            background: "#e0f2fe",
                            color: "#1d4ed8",
                            cursor: "pointer",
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
          </div>
        </div>
      );
    }

    // --- Auto Route Generator panel (placeholder for now) ---
    return (
      <div style={card}>
        <h3 style={{ margin: 0, marginBottom: 6, fontSize: "1rem" }}>
          Auto Route Generator
        </h3>
        <p style={{ margin: "0 0 10px 0", color: "#6b7280" }}>
          This section will use Valhalla routing to automatically generate
          detailed drive test routes inside selected grids and markets.
        </p>
        <ul
          style={{
            margin: "0 0 10px 18px",
            padding: 0,
            color: "#4b5563",
            fontSize: "0.85rem",
          }}
        >
          <li>Select grids from database</li>
          <li>Choose Car / Bike / Drone / Boat modes</li>
          <li>Apply road filters (main roads, skip small streets, toll roads)</li>
          <li>Download KML + HTML in a ZIP</li>
        </ul>

        <button
          type="button"
          onClick={() => (window.location.href = "/routes")}
          style={{
            marginTop: 6,
            width: "100%",
            padding: "8px 10px",
            borderRadius: 999,
            border: "none",
            background: "#22c55e",
            color: "#ffffff",
            fontSize: "0.9rem",
            cursor: "pointer",
          }}
        >
          Open Full Route Planner Page
        </button>
      </div>
    );
  };

  // --- main render ---
  return (
    <div style={{ height: "100%", overflow: "hidden" }}>
      <div
        style={{
          maxWidth: 1300,
          margin: "0 auto",
          padding: "16px 18px",
          boxSizing: "border-box",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        {/* Header */}
        <div>
          <h2
            style={{
              margin: 0,
              fontSize: "1.4rem",
              color: "#111827",
            }}
          >
            Map Data Manager
          </h2>
          <p
            style={{
              margin: "4px 0 0 0",
              fontSize: "0.9rem",
              color: "#6b7280",
            }}
          >
            Manage your grids and prepare data for automatic route generation.
          </p>
        </div>

        {/* Tabs */}
        <div
          style={{
            display: "inline-flex",
            background: "#e5e7eb",
            borderRadius: 999,
            padding: 3,
            marginTop: 6,
            marginBottom: 8,
          }}
        >
          {[
            { id: "import", label: "Import Grid" },
            { id: "create", label: "Create Grid" },
            { id: "auto", label: "Auto Route Generator" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                borderRadius: 999,
                border: "none",
                padding: "6px 14px",
                fontSize: "0.85rem",
                cursor: "pointer",
                background:
                  activeTab === tab.id ? "#111827" : "transparent",
                color: activeTab === tab.id ? "#f9fafb" : "#374151",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Content: left panel + map */}
        <div
          style={{
            flexGrow: 1,
            display: "flex",
            gap: 14,
            minHeight: 480,
          }}
        >
          {/* Left */}
          <div style={{ width: 340 }}>{renderPanel()}</div>

          {/* Right: map with search */}
          <div
            style={{
              flexGrow: 1,
              position: "relative",
              borderRadius: 12,
              overflow: "hidden",
              boxShadow: "0 2px 8px rgba(15,23,42,0.15)",
              background: "#d1d5db",
            }}
          >
            {/* Search overlay */}
            <div
              style={{
                position: "absolute",
                top: 10,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 1000,
                background: "rgba(17,24,39,0.9)",
                borderRadius: 999,
                padding: "4px 6px",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search city, address, grid area..."
                style={{
                  border: "none",
                  outline: "none",
                  borderRadius: 999,
                  padding: "4px 8px",
                  fontSize: "0.8rem",
                  width: 230,
                }}
              />
              <button
                type="button"
                onClick={handleSearch}
                style={{
                  borderRadius: 999,
                  border: "none",
                  padding: "4px 10px",
                  fontSize: "0.8rem",
                  cursor: "pointer",
                  background: "#22c55e",
                  color: "#ffffff",
                }}
              >
                Go
              </button>
            </div>

            <div
              id="mapDataMap"
              style={{ height: "100%", width: "100%" }}
            ></div>
          </div>
        </div>
      </div>
    </div>
  );
}
