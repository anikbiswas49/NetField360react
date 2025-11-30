import { useState, useMemo } from "react";

export default function GridSelector({
  grids,
  selectedGrids,
  onChange,
}) {
  const [filter, setFilter] = useState("");

  const filteredGrids = useMemo(() => {
    const f = filter.trim().toLowerCase();
    if (!f) return grids;
    return grids.filter((g) => {
      const id = (g.grid_id || "").toLowerCase();
      const num = String(g.number || "");
      const market = (g.market || "").toLowerCase();
      return (
        id.includes(f) ||
        num.includes(f) ||
        market.includes(f)
      );
    });
  }, [grids, filter]);

  const toggleGrid = (gridId) => {
    if (selectedGrids.includes(gridId)) {
      onChange(selectedGrids.filter((g) => g !== gridId));
    } else {
      onChange([...selectedGrids, gridId]);
    }
  };

  const selectAll = () => {
    onChange(filteredGrids.map((g) => g.grid_id));
  };

  const clearAll = () => {
    onChange([]);
  };

  return (
    <div style={{ marginBottom: "15px" }}>
      <label>
        <b>Grids:</b>
      </label>

      <input
        type="text"
        placeholder="Search grid or market..."
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        style={{
          width: "100%",
          padding: "6px",
          marginTop: "4px",
          marginBottom: "6px",
        }}
      />

      <div style={{ marginBottom: "6px" }}>
        <button
          type="button"
          onClick={selectAll}
          style={{ marginRight: "4px" }}
        >
          Select All
        </button>
        <button type="button" onClick={clearAll}>
          Unselect All
        </button>
      </div>

      <div
        style={{
          maxHeight: "220px",
          overflowY: "auto",
          border: "1px solid #ccc",
          padding: "4px 6px",
          background: "#fff",
        }}
      >
        {filteredGrids.map((g) => (
          <label
            key={g.id}
            style={{
              display: "block",
              fontSize: "0.86rem",
              marginBottom: "3px",
            }}
          >
            <input
              type="checkbox"
              checked={selectedGrids.includes(g.grid_id)}
              onChange={() => toggleGrid(g.grid_id)}
              style={{ marginRight: "6px" }}
            />
            {g.grid_id} (#{g.number}) – {g.market}
          </label>
        ))}
        {filteredGrids.length === 0 && (
          <div style={{ fontSize: "0.8rem", color: "#777" }}>
            No grids match.
          </div>
        )}
      </div>
    </div>
  );
}
