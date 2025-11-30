import React from "react";

export default function StatsPanel({ stats }) {
  if (!stats || stats.selectedCount === 0) {
    return (
      <div
        style={{
          border: "1px solid #ccc",
          padding: "10px",
          marginTop: "10px",
          background: "#fff",
        }}
      >
        <b>No grids selected.</b>
      </div>
    );
  }

  return (
    <div
      style={{
        border: "1px solid #ccc",
        padding: "10px",
        marginTop: "10px",
        background: "#fff",
      }}
    >
      <h4>Route Statistics</h4>

      <div style={{ marginBottom: "10px" }}>
        <b>Total Grids:</b> {stats.selectedCount}
      </div>

      <div>
        <b>Total Distance:</b> {stats.totalKm.toFixed(2)} km
      </div>

      {stats.times.car > 0 && (
        <div>🚗 Car Time: {stats.times.car.toFixed(1)} hrs</div>
      )}

      {stats.times.bike > 0 && (
        <div>🚴 Bike Time: {stats.times.bike.toFixed(1)} hrs</div>
      )}

      {stats.times.boat > 0 && (
        <div>🛥 Boat Time: {stats.times.boat.toFixed(1)} hrs</div>
      )}

      {stats.times.drone > 0 && (
        <div>🛸 Drone Time: {stats.times.drone.toFixed(1)} hrs</div>
      )}

      <hr />

      <h4>Per-Grid Breakdown</h4>

      {stats.perGrid.map((g) => (
        <div
          key={g.grid_id}
          style={{
            marginBottom: "10px",
            paddingBottom: "10px",
            borderBottom: "1px solid #eee",
          }}
        >
          <b>
            {g.grid_id} — {g.market} #{g.number}
          </b>
          <div>Distance: {g.distanceKm.toFixed(2)} km</div>
          {g.time.car > 0 && (
            <div>Car: {g.time.car.toFixed(1)} hrs</div>
          )}
          {g.time.bike > 0 && (
            <div>Bike: {g.time.bike.toFixed(1)} hrs</div>
          )}
          {g.time.boat > 0 && (
            <div>Boat: {g.time.boat.toFixed(1)} hrs</div>
          )}
          {g.time.drone > 0 && (
            <div>Drone: {g.time.drone.toFixed(1)} hrs</div>
          )}
        </div>
      ))}
    </div>
  );
}
