export default function RouteModeSelector({ routeModes, onChange }) {
  const toggle = (mode) => {
    if (routeModes.includes(mode)) {
      onChange(routeModes.filter((m) => m !== mode));
    } else {
      onChange([...routeModes, mode]);
    }
  };

  return (
    <div style={{ marginBottom: "10px" }}>
      <label>
        <b>Route Modes:</b>
      </label>
      <div style={{ fontSize: "0.9rem", marginTop: "4px" }}>
        <label style={{ display: "block" }}>
          <input
            type="checkbox"
            checked={routeModes.includes("car")}
            onChange={() => toggle("car")}
          />{" "}
          Car
        </label>
        <label style={{ display: "block" }}>
          <input
            type="checkbox"
            checked={routeModes.includes("bike")}
            onChange={() => toggle("bike")}
          />{" "}
          Bike
        </label>
        <label style={{ display: "block" }}>
          <input
            type="checkbox"
            checked={routeModes.includes("boat")}
            onChange={() => toggle("boat")}
          />{" "}
          Boat
        </label>
        <label style={{ display: "block" }}>
          <input
            type="checkbox"
            checked={routeModes.includes("drone")}
            onChange={() => toggle("drone")}
          />{" "}
          Drone
        </label>
      </div>
    </div>
  );
}
