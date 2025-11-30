export default function DroneBoatOptions({ spacing, setSpacing }) {
  return (
    <div style={{ marginBottom: "10px" }}>
      <label>
        <b>Drone / Boat Zigzag Spacing (m):</b>
      </label>
      <div style={{ fontSize: "0.9rem", marginTop: "4px" }}>
        <label>
          <input
            type="radio"
            name="spacing"
            checked={spacing === 500}
            onChange={() => setSpacing(500)}
          />{" "}
          500 m
        </label>
        <br />
        <label>
          <input
            type="radio"
            name="spacing"
            checked={spacing === 750}
            onChange={() => setSpacing(750)}
          />{" "}
          750 m
        </label>
        <br />
        <label>
          <input
            type="radio"
            name="spacing"
            checked={spacing === 950}
            onChange={() => setSpacing(950)}
          />{" "}
          950 m
        </label>
      </div>
    </div>
  );
}
