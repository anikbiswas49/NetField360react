import React, { useEffect } from "react";
import {
  MapContainer,
  TileLayer,
  LayersControl,
  useMap,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet-draw/dist/leaflet.draw.css";
import "leaflet-draw";

// Helper: expose map instance to parent (for search)
function MapReady({ onMapReady }) {
  const map = useMap();

  useEffect(() => {
    if (onMapReady) onMapReady(map);
  }, [map, onMapReady]);

  return null;
}

// Helper: Leaflet.draw tools
function DrawTools({ onShapeCreated, onProvideClear }) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;

    const drawnItems = new L.FeatureGroup();
    map.addLayer(drawnItems);

    const drawControl = new L.Control.Draw({
      draw: {
        polygon: true,
        rectangle: true,
        circle: true,
        polyline: false,
        marker: false,
      },
      edit: {
        featureGroup: drawnItems,
      },
    });

    map.addControl(drawControl);

    function handleCreated(e) {
      // Keep only last shape
      drawnItems.clearLayers();
      drawnItems.addLayer(e.layer);

      const geo = e.layer.toGeoJSON();
      if (onShapeCreated) onShapeCreated(geo);
    }

    map.on(L.Draw.Event.CREATED, handleCreated);

    if (onProvideClear) {
      onProvideClear(() => {
        drawnItems.clearLayers();
      });
    }

    return () => {
      map.off(L.Draw.Event.CREATED, handleCreated);
      map.removeControl(drawControl);
      map.removeLayer(drawnItems);
    };
  }, [map, onShapeCreated, onProvideClear]);

  return null;
}

export default function UnifiedMap({
  center = [39.5, -98.35],
  zoom = 4,
  enableDrawing = false,
  onShapeCreated,
  onProvideClear,
  onMapReady,
  children,
}) {
  return (
    <MapContainer
      center={center}
      zoom={zoom}
      style={{ height: "100%", width: "100%" }}
    >
      <LayersControl position="topright">
        <LayersControl.BaseLayer checked name="OSM Streets">
          <TileLayer
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
          />
        </LayersControl.BaseLayer>

        <LayersControl.BaseLayer name="Google Satellite">
          <TileLayer
            url="https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}"
            maxZoom={20}
            subdomains={["mt0", "mt1", "mt2", "mt3"]}
          />
        </LayersControl.BaseLayer>

        <LayersControl.BaseLayer name="Google Terrain">
          <TileLayer
            url="https://{s}.google.com/vt/lyrs=p&x={x}&y={y}&z={z}"
            maxZoom={20}
            subdomains={["mt0", "mt1", "mt2", "mt3"]}
          />
        </LayersControl.BaseLayer>

        <LayersControl.BaseLayer name="Google Hybrid">
          <TileLayer
            url="https://{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}"
            maxZoom={20}
            subdomains={["mt0", "mt1", "mt2", "mt3"]}
          />
        </LayersControl.BaseLayer>
      </LayersControl>

      {enableDrawing && (
        <DrawTools
          onShapeCreated={onShapeCreated}
          onProvideClear={onProvideClear}
        />
      )}

      {onMapReady && <MapReady onMapReady={onMapReady} />}

      {children}
    </MapContainer>
  );
}
