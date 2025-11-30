import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import "leaflet-draw"; 
import "leaflet-draw/dist/leaflet.draw.css";

export default function BaseMap({ onShapeCreated, onClear }) {
  const mapRef = useRef(null);
  const drawLayerRef = useRef(null);

  useEffect(() => {
    if (mapRef.current) return;

    // --- Init map ---
    const map = L.map("create-grid-map", {
      center: [61.2181, -149.9003],
      zoom: 11,
    });

    mapRef.current = map;

    // --- Basemap ---
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
    }).addTo(map);

    // --- Draw layer ---
    const drawnItems = new L.FeatureGroup();
    map.addLayer(drawnItems);
    drawLayerRef.current = drawnItems;

    // --- Draw Controls ---
    const drawControl = new L.Control.Draw({
      draw: {
        polygon: true,
        rectangle: true,
        circle: true,
        marker: false,
        polyline: false,
      },
      edit: {
        featureGroup: drawnItems,
      },
    });

    map.addControl(drawControl);

    // --- On shape created ---
    map.on(L.Draw.Event.CREATED, (e) => {
      drawnItems.clearLayers();
      drawnItems.addLayer(e.layer);

      const geo = e.layer.toGeoJSON();
      onShapeCreated && onShapeCreated(geo);
    });

    // --- Clear callback ---
    if (onClear) {
      onClear(() => drawnItems.clearLayers());
    }

    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, []);

  return (
    <div id="create-grid-map" style={{ width: "100%", height: "100%" }}></div>
  );
}
