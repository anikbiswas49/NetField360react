export default function RoadFilterSelector({
  roadTypes,
  setRoadTypes,
}) {
  const toggle = (key) => {
    setRoadTypes((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  return (
    <div style={{ marginBottom: "10px" }}>
      <label>
        <b>Road Coverage (Car/Bike):</b>
      </label>

      <div style={{ fontSize: "0.9rem", marginTop: "4px" }}>
        <label style={{ display: "block" }}>
          <input
            type="checkbox"
            checked={roadTypes.all}
            onChange={() => toggle("all")}
          />{" "}
          All roads
        </label>

        <label style={{ display: "block" }}>
          <input
            type="checkbox"
            checked={roadTypes.main}
            onChange={() => toggle("main")}
          />{" "}
          Main roads (primary + secondary)
        </label>

        <label style={{ display: "block" }}>
          <input
            type="checkbox"
            checked={roadTypes.freeways}
            onChange={() => toggle("freeways")}
          />{" "}
          Freeways
        </label>

        <label style={{ display: "block" }}>
          <input
            type="checkbox"
            checked={roadTypes.toll}
            onChange={() => toggle("toll")}
          />{" "}
          Toll Roads
        </label>
      </div>

      <label style={{ display: "block", fontSize: "0.9rem", marginTop: "6px" }}>
        <input
          type="checkbox"
          checked={roadTypes.skipSmall}
          onChange={() => toggle("skipSmall")}
        />{" "}
        Skip small streets
      </label>
    </div>
  );
}
