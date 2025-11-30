// src/pages/GridAssignmentsPage.jsx

import React, { useEffect, useMemo, useState } from "react";
import supabase from "../supabaseClient";
import "./PageCommon.css";

export default function GridAssignmentsPage() {
  const [projects, setProjects] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [teams, setTeams] = useState([]);
  const [grids, setGrids] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [projectVendorTeams, setProjectVendorTeams] = useState([]);

  const [loading, setLoading] = useState(true);
  const [assigning, setAssigning] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);

  const [projectId, setProjectId] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [teamId, setTeamId] = useState("");

  const [gridSearch, setGridSearch] = useState("");
  const [selectedGridIds, setSelectedGridIds] = useState(new Set());

  const [statusFilter, setStatusFilter] = useState("all");
  const [statusForUpdate, setStatusForUpdate] = useState("completed");

  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  // INITIAL LOAD
  useEffect(() => {
    async function loadAll() {
      try {
        setLoading(true);
        setErrorMsg("");

        const [
          { data: projectsData },
          { data: vendorsData },
          { data: teamsData },
          { data: gridsData },
          { data: assignmentData },
          { data: pvtData },
        ] = await Promise.all([
          supabase.from("projects").select("*").order("created_at", { ascending: false }),
          supabase.from("vendors").select("*").order("name", { ascending: true }),
          supabase.from("vendor_teams").select("*").order("created_at", { ascending: false }),
          supabase.from("grids").select("*").order("id", { ascending: true }),
          supabase.from("grid_assignments").select("*").order("assigned_at", { ascending: false }),
          supabase.from("project_vendor_teams").select("*").order("created_at", { ascending: false }),
        ]);

        setProjects(projectsData || []);
        setVendors(vendorsData || []);
        setTeams(teamsData || []);
        setGrids(gridsData || []);
        setAssignments(assignmentData || []);
        setProjectVendorTeams(pvtData || []);
      } catch (err) {
        console.error("Error loading assignment data:", err);
        setErrorMsg(err.message || String(err));
      } finally {
        setLoading(false);
      }
    }

    loadAll();
  }, []);

  // HELPERS
  const assignmentByGridId = (gridId) =>
    assignments.find(
      (a) =>
        a.grid_id === gridId &&
        (!projectId || a.project_id === projectId) &&
        (!vendorId || a.vendor_id === vendorId) &&
        (!teamId || a.team_id === teamId)
    );

  const clearSelection = () => setSelectedGridIds(new Set());

  const toggleGridSelection = (gridId) => {
    setSelectedGridIds((prev) => {
      const next = new Set(prev);
      if (next.has(gridId)) next.delete(gridId);
      else next.add(gridId);
      return next;
    });
  };

  // 🔐 STRICT FILTERING BASED ON project_vendor_teams

  // vendors allowed for the selected project
  const allowedVendorIdsForProject = useMemo(() => {
    if (!projectId) return null;
    const set = new Set(
      projectVendorTeams
        .filter((link) => link.project_id === projectId)
        .map((link) => link.vendor_id)
    );
    return set;
  }, [projectId, projectVendorTeams]);

  // teams allowed for the selected project + vendor
  const allowedTeamIdsForProjectVendor = useMemo(() => {
    if (!projectId || !vendorId) return null;
    const set = new Set(
      projectVendorTeams
        .filter(
          (link) => link.project_id === projectId && link.vendor_id === vendorId
        )
        .map((link) => link.team_id)
    );
    return set;
  }, [projectId, vendorId, projectVendorTeams]);

  // Vendors dropdown options (strict)
  const filteredVendors = useMemo(() => {
    if (!projectId || !allowedVendorIdsForProject) return vendors;
    return vendors.filter((v) => allowedVendorIdsForProject.has(v.id));
  }, [vendors, projectId, allowedVendorIdsForProject]);

  // Teams dropdown options (strict)
  const teamsForVendor = useMemo(() => {
    if (!vendorId) return [];
    let base = teams.filter((t) => t.vendor_id === vendorId);
    if (allowedTeamIdsForProjectVendor) {
      base = base.filter((t) => allowedTeamIdsForProjectVendor.has(t.id));
    }
    return base;
  }, [teams, vendorId, allowedTeamIdsForProjectVendor]);

  // Assignments in current context
  const assignmentsForContext = useMemo(
    () =>
      assignments.filter(
        (a) =>
          (!projectId || a.project_id === projectId) &&
          (!vendorId || a.vendor_id === vendorId) &&
          (!teamId || a.team_id === teamId)
      ),
    [assignments, projectId, vendorId, teamId]
  );

  // Grids filtering + status filtering
  const filteredGrids = useMemo(() => {
    const s = gridSearch.toLowerCase();
    let base = grids;

    if (s) {
      base = base.filter((g) => {
        const market = (g.market || "").toLowerCase();
        const gridIdStr = (g.grid_id || "").toLowerCase();
        const numberStr = String(g.number || "");
        return (
          market.includes(s) ||
          gridIdStr.includes(s) ||
          numberStr.includes(s)
        );
      });
    }

    if (statusFilter === "all") return base;

    return base.filter((g) => {
      const a = assignmentByGridId(g.id);
      return a?.status === statusFilter;
    });
  }, [grids, gridSearch, statusFilter, assignments, projectId, vendorId, teamId]);

  // COUNTS
  const countsByStatus = useMemo(() => {
    const counts = { pending: 0, in_progress: 0, completed: 0 };
    assignmentsForContext.forEach((a) => {
      if (counts[a.status] !== undefined) counts[a.status]++;
    });
    return counts;
  }, [assignmentsForContext]);

  const currentProject = projects.find((p) => p.id === projectId);
  const currentVendor = vendors.find((v) => v.id === vendorId);
  const currentTeam = teams.find((t) => t.id === teamId);

  // ASSIGN SELECTED GRIDS
  const handleAssignSelected = async () => {
    setErrorMsg("");
    setSuccessMsg("");

    if (!projectId || !vendorId || !teamId) {
      setErrorMsg("Project, Vendor, and Team must be selected before assigning grids.");
      return;
    }

    // Extra strict safety: ensure (projectId, vendorId, teamId) is in project_vendor_teams
    const hasLink = projectVendorTeams.some(
      (link) =>
        link.project_id === projectId &&
        link.vendor_id === vendorId &&
        link.team_id === teamId
    );

    if (!hasLink) {
      setErrorMsg(
        "Selected team is not linked to this project/vendor. Please link it on the Project ↔ Vendor/Teams page first."
      );
      return;
    }

    if (selectedGridIds.size === 0) {
      setErrorMsg("Please select at least one grid to assign.");
      return;
    }

    try {
      setAssigning(true);

      const rows = Array.from(selectedGridIds).map((gridId) => ({
        project_id: projectId,
        vendor_id: vendorId,
        team_id: teamId,
        grid_id: gridId,
        status: "pending",
      }));

      const { error } = await supabase.from("grid_assignments").insert(rows);

      if (error) {
        console.error("Error inserting assignments:", error);
        setErrorMsg(error.message);
      } else {
        setSuccessMsg("Grids assigned to team successfully.");
      }

      const { data: refreshed, error: reloadErr } = await supabase
        .from("grid_assignments")
        .select("*")
        .order("assigned_at", { ascending: false });

      if (!reloadErr && refreshed) setAssignments(refreshed);
      clearSelection();
    } catch (err) {
      console.error("Unexpected error assigning grids:", err);
      setErrorMsg(err.message || String(err));
    } finally {
      setAssigning(false);
    }
  };

  // BULK STATUS UPDATE
  const handleBulkStatusUpdate = async () => {
    setErrorMsg("");
    setSuccessMsg("");

    if (selectedGridIds.size === 0) {
      setErrorMsg("Select at least one assigned grid to update status.");
      return;
    }

    const gridIds = Array.from(selectedGridIds);

    try {
      setStatusUpdating(true);

      const { error } = await supabase
        .from("grid_assignments")
        .update({
          status: statusForUpdate,
          started_at:
            statusForUpdate === "in_progress" ? new Date().toISOString() : null,
          completed_at:
            statusForUpdate === "completed" ? new Date().toISOString() : null,
        })
        .in("grid_id", gridIds);

      if (error) {
        console.error("Error updating assignment status:", error);
        setErrorMsg(error.message);
        return;
      }

      const { data: refreshed, error: reloadErr } = await supabase
        .from("grid_assignments")
        .select("*")
        .order("assigned_at", { ascending: false });

      if (!reloadErr && refreshed) setAssignments(refreshed);

      setSuccessMsg("Status updated successfully.");
      clearSelection();
    } catch (err) {
      console.error("Unexpected error updating status:", err);
      setErrorMsg(err.message || String(err));
    } finally {
      setStatusUpdating(false);
    }
  };

  // RENDER
  return (
    <div
      className="page-grid"
      style={{
        gridTemplateColumns: "0.9fr 1.4fr 0.9fr",
        alignItems: "stretch",
      }}
    >
      {/* LEFT COLUMN: Filters */}
      <div className="card">
        <div className="card-header">
          <h2>Filters</h2>
          <p>Select project, vendor, and team.</p>
        </div>
        <div className="card-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="form-group">
            <label>Project</label>
            <select
              value={projectId}
              onChange={(e) => {
                const val = e.target.value;
                setProjectId(val);
                setVendorId("");
                setTeamId("");
                clearSelection();
              }}
            >
              <option value="">All projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label>Vendor</label>
            <select
              value={vendorId}
              onChange={(e) => {
                const val = e.target.value;
                setVendorId(val);
                setTeamId("");
                clearSelection();
              }}
            >
              <option value="">All vendors</option>
              {filteredVendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
              {projectId && filteredVendors.length === 0 && (
                <option value="" disabled>
                  No vendors linked to this project
                </option>
              )}
            </select>
          </div>

          <div className="form-group">
            <label>Team</label>
            <select
              value={teamId}
              onChange={(e) => {
                setTeamId(e.target.value);
                clearSelection();
              }}
            >
              <option value="">All teams</option>
              {teamsForVendor.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.team_name}
                </option>
              ))}
              {vendorId && teamsForVendor.length === 0 && (
                <option value="" disabled>
                  No teams linked for this project/vendor
                </option>
              )}
            </select>
          </div>

          <div className="form-group">
            <label>Grid Status Filter</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All grids</option>
              <option value="pending">Pending only</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          <div style={{ fontSize: "0.78rem", opacity: 0.8 }}>
            {loading
              ? "Loading data…"
              : `Showing ${filteredGrids.length} of ${grids.length} grids`}
          </div>
        </div>
      </div>

      {/* CENTER COLUMN: Grids List */}
      <div className="card">
        <div className="card-header">
          <h2>Grids</h2>
          <p>Select grids to assign or update status.</p>
        </div>
        <div className="card-body" style={{ display: "flex", flexDirection: "column" }}>
          <div className="form-group" style={{ marginBottom: 8 }}>
            <label>Search grids</label>
            <input
              type="text"
              placeholder="Search by market / grid id / number…"
              value={gridSearch}
              onChange={(e) => setGridSearch(e.target.value)}
            />
          </div>

          <div
            style={{
              flex: 1,
              overflowY: "auto",
              borderRadius: 10,
              border: "1px solid rgba(55,65,81,0.6)",
              background: "rgba(15,23,42,0.9)",
              padding: 6,
            }}
          >
            {filteredGrids.map((g) => {
              const assignment = assignmentByGridId(g.id);
              const isSelected = selectedGridIds.has(g.id);

              let chipColor = "#6b7280";
              let chipBg = "rgba(107,114,128,0.25)";
              if (assignment?.status === "pending") {
                chipColor = "#fbbf24";
                chipBg = "rgba(251,191,36,0.18)";
              } else if (assignment?.status === "in_progress") {
                chipColor = "#38bdf8";
                chipBg = "rgba(56,189,248,0.16)";
              } else if (assignment?.status === "completed") {
                chipColor = "#4ade80";
                chipBg = "rgba(74,222,128,0.18)";
              }

              return (
                <label
                  key={g.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 8px",
                    marginBottom: 4,
                    borderRadius: 8,
                    cursor: "pointer",
                    background: isSelected
                      ? "rgba(34,197,94,0.25)"
                      : "transparent",
                    border: isSelected
                      ? "1px solid rgba(34,197,94,0.7)"
                      : "1px solid transparent",
                    fontSize: "0.82rem",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleGridSelection(g.id)}
                  />
                  <div style={{ flex: 1 }}>
                    <div>
                      <strong>{g.grid_id || `Grid ${g.id}`}</strong>{" "}
                      {g.number !== undefined && (
                        <span style={{ opacity: 0.7 }}>#{g.number}</span>
                      )}
                    </div>
                    <div style={{ opacity: 0.7 }}>
                      {g.market || "No market"}{" "}
                      {assignment && (
                        <>
                          · <span>{assignment.status || "pending"}</span>
                        </>
                      )}
                    </div>
                  </div>
                  {assignment && (
                    <span
                      style={{
                        fontSize: "0.7rem",
                        padding: "2px 8px",
                        borderRadius: 999,
                        color: chipColor,
                        background: chipBg,
                        border: `1px solid ${chipColor}40`,
                        textTransform: "capitalize",
                      }}
                    >
                      {assignment.status || "pending"}
                    </span>
                  )}
                </label>
              );
            })}

            {!filteredGrids.length && !loading && (
              <div style={{ opacity: 0.7, fontSize: "0.8rem" }}>
                No grids match the current filters.
              </div>
            )}
          </div>

          <div
            style={{
              marginTop: 8,
              display: "flex",
              justifyContent: "space-between",
              gap: 8,
              fontSize: "0.78rem",
            }}
          >
            <span>Selected: {selectedGridIds.size}</span>
            <button
              type="button"
              className="btn-ghost"
              onClick={clearSelection}
              style={{ padding: "4px 10px" }}
            >
              Clear selection
            </button>
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN: Assignment actions & summary */}
      <div className="card">
        <div className="card-header">
          <h2>Assignment Actions</h2>
          <p>Assign grids and update status.</p>
        </div>

        <div className="card-body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div
            style={{
              borderRadius: 10,
              border: "1px solid rgba(55,65,81,0.7)",
              padding: 10,
              background: "rgba(15,23,42,0.95)",
            }}
          >
            <div style={{ fontSize: "0.8rem", marginBottom: 4 }}>
              <strong>Context</strong>
            </div>
            <div style={{ fontSize: "0.78rem", opacity: 0.85 }}>
              <div>
                Project: <strong>{currentProject?.name || "All"}</strong>
              </div>
              <div>
                Vendor: <strong>{currentVendor?.name || "All"}</strong>
              </div>
              <div>
                Team: <strong>{currentTeam?.team_name || "All"}</strong>
              </div>
            </div>
          </div>

          <div
            style={{
              borderRadius: 10,
              border: "1px solid rgba(55,65,81,0.7)",
              padding: 10,
              background: "rgba(15,23,42,0.95)",
            }}
          >
            <div style={{ fontSize: "0.8rem", marginBottom: 4 }}>
              <strong>Status Overview</strong>
            </div>
            <div style={{ fontSize: "0.78rem", opacity: 0.85 }}>
              <div>Pending: {countsByStatus.pending}</div>
              <div>In Progress: {countsByStatus.in_progress}</div>
              <div>Completed: {countsByStatus.completed}</div>
              <div style={{ marginTop: 4 }}>
                Total assignments: {assignmentsForContext.length}
              </div>
            </div>
          </div>

          {(errorMsg || successMsg) && (
            <div
              style={{
                fontSize: "0.78rem",
                padding: 8,
                borderRadius: 8,
                border: `1px solid ${
                  errorMsg ? "#f97373" : "rgba(34,197,94,0.7)"
                }`,
                background: errorMsg
                  ? "rgba(220,38,38,0.08)"
                  : "rgba(22,163,74,0.08)",
                color: errorMsg ? "#fecaca" : "#bbf7d0",
              }}
            >
              {errorMsg || successMsg}
            </div>
          )}

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 8,
              marginTop: 4,
            }}
          >
            <button
              type="button"
              className="btn-primary"
              disabled={assigning}
              onClick={handleAssignSelected}
            >
              {assigning ? "Assigning…" : "Assign selected grids"}
            </button>

            <div
              style={{
                borderRadius: 8,
                border: "1px dashed rgba(148,163,184,0.7)",
                padding: 8,
                fontSize: "0.78rem",
              }}
            >
              <div style={{ marginBottom: 4 }}>
                <strong>Bulk status update</strong>
              </div>
              <div className="form-group" style={{ marginBottom: 6 }}>
                <label style={{ fontSize: "0.75rem" }}>Set status to</label>
                <select
                  value={statusForUpdate}
                  onChange={(e) => setStatusForUpdate(e.target.value)}
                >
                  <option value="pending">Pending</option>
                  <option value="in_progress">In Progress</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
              <button
                type="button"
                className="btn-ghost"
                disabled={statusUpdating}
                onClick={handleBulkStatusUpdate}
                style={{ width: "100%", padding: "6px 12px" }}
              >
                {statusUpdating ? "Updating…" : "Update selected grids"}
              </button>
              <div style={{ marginTop: 4, opacity: 0.7 }}>
                Uses current selection from the grid list.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
