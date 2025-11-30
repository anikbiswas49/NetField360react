// src/pages/Dashboard.jsx

import React, { useEffect, useMemo, useState } from "react";
import supabase from "../supabaseClient";
import "./PageCommon.css";

// Recharts
import {
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

// Map
import MarketMap from "../components/MarketMap.jsx";

// main colors aligned with statuses / polygons
const CARD_COLORS = {
  total: "#22c1c3",       // teal
  assigned: "#3b82f6",    // blue
  pending: "#facc15",     // yellow
  inProgress: "#38bdf8",  // sky
  completed: "#22c55e",   // green
};

export default function Dashboard() {
  const [projects, setProjects] = useState([]);
  const [grids, setGrids] = useState([]);
  const [assignments, setAssignments] = useState([]);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  // Filters
  const [projectFilter, setProjectFilter] = useState("");
  const [marketFilter, setMarketFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");

  // Load all data from Supabase
  useEffect(() => {
    async function loadAll() {
      try {
        setLoading(true);
        setErrorMsg("");

        const [
          { data: projectsData, error: projErr },
          { data: gridsData, error: gridErr },
          { data: assignmentsData, error: assignErr },
        ] = await Promise.all([
          supabase.from("projects").select("*"),
          supabase.from("grids").select("*"),
          supabase.from("grid_assignments").select("*"),
        ]);

        if (projErr || gridErr || assignErr) {
          throw projErr || gridErr || assignErr;
        }

        setProjects(projectsData || []);
        setGrids(gridsData || []);
        setAssignments(assignmentsData || []);
      } catch (err) {
        console.error("Error loading dashboard data:", err);
        setErrorMsg(err.message || String(err));
      } finally {
        setLoading(false);
      }
    }

    loadAll();
  }, []);

  // Map grid_id -> grid row
  const gridMap = useMemo(() => {
    const m = new Map();
    grids.forEach((g) => m.set(g.id, g));
    return m;
  }, [grids]);

  // Distinct markets for filter (auto-loaded from grids)
  const markets = useMemo(() => {
    const set = new Set();
    grids.forEach((g) => {
      if (g.market) set.add(g.market);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [grids]);

  // Base filtered assignments (project + status + market)
  const assignmentsFilteredBase = useMemo(() => {
    return assignments.filter((a) => {
      if (projectFilter && a.project_id !== projectFilter) return false;
      if (statusFilter !== "all" && a.status !== statusFilter) return false;

      if (marketFilter) {
        const g = gridMap.get(a.grid_id);
        if (!g || g.market !== marketFilter) return false;
      }
      return true;
    });
  }, [assignments, projectFilter, statusFilter, marketFilter, gridMap]);

  // Apply search (market / grid_id / number) to base assignments
  const assignmentsFiltered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return assignmentsFilteredBase;

    return assignmentsFilteredBase.filter((a) => {
      const g = gridMap.get(a.grid_id);
      if (!g) return false;
      const market = (g.market || "").toLowerCase();
      const gid = (g.grid_id || "").toLowerCase();
      const num = String(g.number || "");
      return (
        market.includes(term) ||
        gid.includes(term) ||
        num.includes(term)
      );
    });
  }, [assignmentsFilteredBase, gridMap, searchTerm]);

  // Grids used for the "Total grids" card & map (respect filters)
  const gridsForCards = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();

    let baseGrids = grids.filter((g) => {
      if (marketFilter && g.market !== marketFilter) return false;
      if (!term) return true;

      const market = (g.market || "").toLowerCase();
      const gid = (g.grid_id || "").toLowerCase();
      const num = String(g.number || "");
      return (
        market.includes(term) ||
        gid.includes(term) ||
        num.includes(term)
      );
    });

    // If project or status filters are active, limit total grids to those
    // that appear in assignmentsFilteredBase
    if (projectFilter || statusFilter !== "all" || marketFilter) {
      const allowedGridIds = new Set(
        assignmentsFilteredBase.map((a) => a.grid_id)
      );
      baseGrids = baseGrids.filter((g) => allowedGridIds.has(g.id));
    }

    return baseGrids;
  }, [
    grids,
    searchTerm,
    projectFilter,
    statusFilter,
    marketFilter,
    assignmentsFilteredBase,
  ]);

  // KPI counts (based on assignmentsFiltered)
  const totalGridsCard = gridsForCards.length;

  const assignedGridIds = useMemo(() => {
    const s = new Set();
    assignmentsFiltered.forEach((a) => s.add(a.grid_id));
    return s;
  }, [assignmentsFiltered]);

  const assignedCount = assignedGridIds.size;
  const pendingCount = assignmentsFiltered.filter(
    (a) => a.status === "pending"
  ).length;
  const inProgressCount = assignmentsFiltered.filter(
    (a) => a.status === "in_progress"
  ).length;
  const completedCount = assignmentsFiltered.filter(
    (a) => a.status === "completed"
  ).length;

  // Data for charts
  const statusPieData = [
    { name: "Pending", value: pendingCount },
    { name: "In Progress", value: inProgressCount },
    { name: "Completed", value: completedCount },
  ];

  const projectWorkloadData = useMemo(() => {
    const counts = new Map();
    assignmentsFiltered.forEach((a) => {
      const key = a.project_id || "unassigned";
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    const rows = [];
    counts.forEach((count, projectId) => {
      const p = projects.find((pr) => pr.id === projectId);
      rows.push({
        name: p?.name || "Unassigned",
        assigned: count,
      });
    });
    return rows;
  }, [assignmentsFiltered, projects]);

  const currentProject = projects.find((p) => p.id === projectFilter);

  const statusLabel =
    statusFilter === "all"
      ? "All"
      : statusFilter === "in_progress"
      ? "In Progress"
      : statusFilter.charAt(0).toUpperCase() + statusFilter.slice(1);

  return (
    <div className="page">
      {/* OVERVIEW TITLE */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-header">
          <h1>Dashboard — OOOTech FieldVision</h1>
          <p>
            High-level view of drive-test workload across markets, projects,
            grids and assignment status.
          </p>
        </div>
      </div>

      {/* FILTER BAR */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-header">
          <h2>Filters</h2>
          <p>Filter by project, market, grid status, or search by grid details.</p>
        </div>

        <div
          className="card-body"
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
            alignItems: "flex-end",
          }}
        >
          {/* Project filter */}
          <div className="form-group" style={{ minWidth: 180, flex: "1 1 180px" }}>
            <label>Project</label>
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
            >
              <option value="">All projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Market filter */}
          <div className="form-group" style={{ minWidth: 180, flex: "1 1 180px" }}>
            <label>Market</label>
            <select
              value={marketFilter}
              onChange={(e) => setMarketFilter(e.target.value)}
            >
              <option value="">All markets</option>
              {markets.map((mkt) => (
                <option key={mkt} value={mkt}>
                  {mkt}
                </option>
              ))}
            </select>
          </div>

          {/* Status filter */}
          <div className="form-group" style={{ minWidth: 160, flex: "1 1 160px" }}>
            <label>Grid Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          {/* Search */}
          <div className="form-group" style={{ minWidth: 240, flex: "2 1 240px" }}>
            <label>Search (market, grid id, number)</label>
            <input
              type="text"
              placeholder="e.g. Anchorage, G13780009, 12..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>

        <div
          style={{
            padding: "4px 16px 10px",
            fontSize: "0.78rem",
            opacity: 0.8,
          }}
        >
          Project: <strong>{currentProject?.name || "All"}</strong> · Market:{" "}
          <strong>{marketFilter || "All"}</strong> · Status:{" "}
          <strong>{statusLabel}</strong>
        </div>
      </div>

      {/* ERROR MESSAGE */}
      {errorMsg && (
        <div
          style={{
            padding: 10,
            background: "rgba(248,113,113,0.1)",
            border: "1px solid #f87171",
            borderRadius: 8,
            marginBottom: 16,
            fontSize: "0.85rem",
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* KPI CARDS - SIZE LIKE REFERENCE IMAGE */}
      <div
        className="page-grid"
        style={{
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 16,
          marginBottom: 20,
        }}
      >
        {/* Total Grids */}
        <div
          className="card"
          style={{
            minHeight: 90,
            padding: 14,
            borderRadius: 18,
            background: `linear-gradient(135deg, ${CARD_COLORS.total}, #059669)`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div style={{ fontSize: "0.78rem", opacity: 0.85, color: "#ecfdf5" }}>
            Total Grids (after filters)
          </div>
          <div
            style={{
              fontSize: "1.7rem",
              fontWeight: 700,
              color: "#ecfdf5",
            }}
          >
            {totalGridsCard}
          </div>
        </div>

        {/* Assigned */}
        <div
          className="card"
          style={{
            minHeight: 90,
            padding: 14,
            borderRadius: 18,
            background: `linear-gradient(135deg, ${CARD_COLORS.assigned}, #1d4ed8)`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div style={{ fontSize: "0.78rem", opacity: 0.9, color: "#eff6ff" }}>
            Assigned Grids
          </div>
          <div
            style={{
              fontSize: "1.7rem",
              fontWeight: 700,
              color: "#eff6ff",
            }}
          >
            {assignedCount}
          </div>
        </div>

        {/* Pending */}
        <div
          className="card"
          style={{
            minHeight: 90,
            padding: 14,
            borderRadius: 18,
            background: `linear-gradient(135deg, ${CARD_COLORS.pending}, #eab308)`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div style={{ fontSize: "0.78rem", opacity: 0.9, color: "#fefce8" }}>
            Pending
          </div>
          <div
            style={{
              fontSize: "1.7rem",
              fontWeight: 700,
              color: "#fefce8",
            }}
          >
            {pendingCount}
          </div>
        </div>

        {/* In Progress */}
        <div
          className="card"
          style={{
            minHeight: 90,
            padding: 14,
            borderRadius: 18,
            background: `linear-gradient(135deg, ${CARD_COLORS.inProgress}, #0ea5e9)`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div style={{ fontSize: "0.78rem", opacity: 0.9, color: "#e0f2fe" }}>
            In Progress
          </div>
          <div
            style={{
              fontSize: "1.7rem",
              fontWeight: 700,
              color: "#e0f2fe",
            }}
          >
            {inProgressCount}
          </div>
        </div>

        {/* Completed */}
        <div
          className="card"
          style={{
            minHeight: 90,
            padding: 14,
            borderRadius: 18,
            background: `linear-gradient(135deg, ${CARD_COLORS.completed}, #15803d)`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <div style={{ fontSize: "0.78rem", opacity: 0.9, color: "#dcfce7" }}>
            Completed
          </div>
          <div
            style={{
              fontSize: "1.7rem",
              fontWeight: 700,
              color: "#dcfce7",
            }}
          >
            {completedCount}
          </div>
        </div>
      </div>

      {/* PIE CHART */}
      <div className="card" style={{ marginTop: 4 }}>
        <div className="card-header">
          <h2>Assignment Status Mix</h2>
          <p>Breakdown of pending, in-progress, and completed assignments (after filters).</p>
        </div>
        <div className="card-body" style={{ height: 260 }}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={statusPieData}
                cx="50%"
                cy="50%"
                outerRadius={80}
                dataKey="value"
                label
              >
                <Cell fill={CARD_COLORS.pending} />
                <Cell fill={CARD_COLORS.inProgress} />
                <Cell fill={CARD_COLORS.completed} />
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* LINE CHART */}
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-header">
          <h2>Grids Assigned per Project</h2>
          <p>Distribution of assignments across projects (respecting filters).</p>
        </div>
        <div className="card-body" style={{ height: 260 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={projectWorkloadData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" interval={0} angle={-15} textAnchor="end" />
              <YAxis />
              <Tooltip />
              <Line
                type="monotone"
                dataKey="assigned"
                stroke={CARD_COLORS.assigned}
                strokeWidth={3}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* MARKET MAP */}
      <div className="card" style={{ marginTop: 16 }}>
        <div className="card-header">
          <h2>Market Completion Map</h2>
          <p>Completion intensity by market based on filtered grids and assignments.</p>
        </div>
        <div className="card-body">
          <MarketMap grids={gridsForCards} assignments={assignmentsFiltered} />
        </div>
      </div>

      {loading && (
        <p style={{ marginTop: 16, fontSize: "0.85rem", opacity: 0.8 }}>
          Loading dashboard data…
        </p>
      )}
    </div>
  );
}
