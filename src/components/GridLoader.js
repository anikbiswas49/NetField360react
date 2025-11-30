import L from "leaflet";

export default async function loadGrids(map) {
  try {
    const res = await fetch("/grids/grids.geojson");
    const data = await res.json();

    L.geoJSON(data, {
      style: {
        color: "#00ffff",
        weight: 1,
        fillColor: "#00ffff",
        fillOpacity: 0.4,
      },
    }).addTo(map);
  } catch (err) {
    console.error("Unexpected error loading grids:", err);
  }
}
