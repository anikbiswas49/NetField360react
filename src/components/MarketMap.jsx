import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import L from "leaflet";

const statusColor = (percent) => {
  if (percent >= 80) return "green";
  if (percent >= 40) return "yellow";
  return "red";
};

export default function MarketMap({ grids, assignments }) {
  const markets = {};

  grids.forEach((g) => {
    const a = assignments.filter(x => x.grid_id === g.id);
    const completed = a.filter(x => x.status === "completed").length;
    const percent = a.length === 0 ? 0 : Math.round((completed / a.length) * 100);

    if (!markets[g.market]) {
      markets[g.market] = { total: 0, completed: 0, percent: 0 };
    }

    markets[g.market].total++;
    markets[g.market].completed += completed;
    markets[g.market].percent = Math.round(
      (markets[g.market].completed / markets[g.market].total) * 100
    );
  });

  // DEFAULT ALASKA CENTER
  const defaultCenter = [64.2008, -149.4937];

  return (
    <div style={{ height: "350px", width: "100%" }}>
      <MapContainer
        center={defaultCenter}
        zoom={4}
        style={{ height: "100%", width: "100%", borderRadius: "12px" }}
        scrollWheelZoom={true}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution="&copy; OpenStreetMap"
        />

        {Object.entries(markets).map(([market, data], idx) => {
          const lat = 60 + idx * 0.1;  // TEMP placeholder
          const lng = -150 + idx * 0.1; // You can replace with actual market coords

          return (
            <Marker
              key={market}
              position={[lat, lng]}
              icon={L.divIcon({
                className: "custom-marker",
                html: `<div style="
                  background:${statusColor(data.percent)};
                  width:18px;height:18px;
                  border-radius:50%;
                  border:2px solid white;">
                </div>`
              })}
            >
              <Popup>
                <strong>{market}</strong>
                <br />
                Completion: {data.percent}%
                <br />
                Total grids: {data.total}
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
}
