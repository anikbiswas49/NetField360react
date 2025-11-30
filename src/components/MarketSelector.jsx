import { useState, useMemo } from "react";

export default function MarketSelector({
  markets,
  selectedMarkets,
  onChange,
}) {
  const [filter, setFilter] = useState("");

  const filteredMarkets = useMemo(() => {
    const f = filter.trim().toLowerCase();
    if (!f) return markets;
    return markets.filter((m) => m.toLowerCase().includes(f));
  }, [markets, filter]);

  const toggleMarket = (market) => {
    if (selectedMarkets.includes(market)) {
      onChange(selectedMarkets.filter((m) => m !== market));
    } else {
      onChange([...selectedMarkets, market]);
    }
  };

  const selectAll = () => {
    onChange(filteredMarkets);
  };

  const clearAll = () => {
    onChange([]);
  };

  return (
    <div style={{ marginBottom: "15px" }}>
      <label>
        <b>Markets:</b>
      </label>

      <input
        type="text"
        placeholder="Search market..."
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
          maxHeight: "160px",
          overflowY: "auto",
          border: "1px solid #ccc",
          padding: "4px 6px",
          background: "#fff",
        }}
      >
        {filteredMarkets.map((m) => (
          <label
            key={m}
            style={{
              display: "block",
              fontSize: "0.9rem",
              marginBottom: "3px",
            }}
          >
            <input
              type="checkbox"
              checked={selectedMarkets.includes(m)}
              onChange={() => toggleMarket(m)}
              style={{ marginRight: "6px" }}
            />
            {m}
          </label>
        ))}
        {filteredMarkets.length === 0 && (
          <div style={{ fontSize: "0.8rem", color: "#777" }}>
            No markets match.
          </div>
        )}
      </div>
    </div>
  );
}
