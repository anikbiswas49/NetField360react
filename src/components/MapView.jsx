import { useEffect } from "react";
import L from "leaflet";
import tokml from "tokml";

// CSS
import "leaflet/dist/leaflet.css";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import "leaflet-control-geocoder/dist/Control.Geocoder.css";

// JS
import "@geoman-io/leaflet-geoman-free";
import "leaflet-control-geocoder";

const MapView = () => {
  useEffect(() => {
    // Create map
    const map = L.map("map", {
      center: [32.7767, -96.7970],
      zoom: 10,
    });

    // Tile layer
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
    }).addTo(map);

    // ⭐ Enable Geoman
    map.pm.addControls({
      position: "topleft",
      drawCircle: true,
      drawPolyline: true,
      drawPolygon: true,
      drawRectangle: true,
      drawMarker: true,
      drawCircleMarker: true,
      editMode: true,
      removalMode: true,
    });

    map.on("pm:create", (e) => {
      console.log("Shape Drawn:", e.layer.toGeoJSON());
    });

    // Search
    L.Control.geocoder({ defaultMarkGeocode: false })
      .on("markgeocode", (e) => map.setView(e.geocode.center, 15))
      .addTo(map);

    // ---------- EXPORT FUNCTIONS ----------
    window.exportGeoJSON = () => {
      const features = [];
      map.eachLayer((layer) => {
        if (layer.toGeoJSON) features.push(layer.toGeoJSON());
      });

      const geo = {
        type: "FeatureCollection",
        features,
      };

      const blob = new Blob([JSON.stringify(geo, null, 2)], {
        type: "application/json",
      });

      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "shapes.geojson";
      link.click();
    };

    window.exportJSON = () => {
      const shapes = [];
      map.eachLayer((layer) => {
        if (layer.toGeoJSON) shapes.push(layer.toGeoJSON());
      });

      const blob = new Blob([JSON.stringify(shapes, null, 2)], {
        type: "application/json",
      });

      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "shapes.json";
      link.click();
    };

    window.exportKML = () => {
      const features = [];
      map.eachLayer((layer) => {
        if (layer.toGeoJSON) features.push(layer.toGeoJSON());
      });

      const geo = {
        type: "FeatureCollection",
        features,
      };

      const kml = tokml(geo);

      const blob = new Blob([kml], {
        type: "application/vnd.google-earth.kml+xml",
      });

      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "shapes.kml";
      link.click();
    };

    return () => map.remove();
  }, []);

  return (
    <>
      <div id="map" style={{ height: "100vh", width: "100%" }}></div>

      {/* Export Buttons */}
      <div
        style={{
          position: "absolute",
          top: "10px",
          right: "10px",
          zIndex: 9999,
          display: "flex",
          flexDirection: "column",
          gap: "6px",
        }}
      >
        <button onClick={() => window.exportGeoJSON()}>Export GeoJSON</button>
        <button onClick={() => window.exportKML()}>Export KML</button>
        <button onClick={() => window.exportJSON()}>Export JSON</button>
      </div>
    </>
  );
};

export default MapView;
