// src/pages/ProjectVendorTeamsPage.jsx

import React, { useEffect, useMemo, useState } from "react";
import supabase from "../supabaseClient";
import "./PageCommon.css";

export default function ProjectVendorTeamsPage() {
  const [projects, setProjects] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [teams, setTeams] = useState([]);
  const [assignments, setAssignments] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [projectId, setProjectId] = useState("");
  const [vendorId, setVendorId] = useState("");
  const [teamId, setTeamId] = useState("");
  const [role, setRole] = useState("");
  const [notes, setNotes] = useState("");

  const [selectedAssignId, setSelectedAssignId] = useState(null);

  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const isEditing = !!selectedAssignId;

  // Load all items
  useEffect(() => {
    async function loadAll() {
      try {
        setLoading(true);

        const [
          { data: projectsData },
          { data: vendorsData },
          { data: teamsData },
          { data: assignedData }
        ] = await Promise.all([
          supabase.from("projects").select("*").order("created_at", { ascending: false }),
          supabase.from("vendors").select("*").order("name", { ascending: true }),
          supabase.from("vendor_teams").select("*").order("created_at", { ascending: false }),
          supabase.from("project_vendor_teams").select("*").order("created_at", { ascending: false })
        ]);

        setProjects(projectsData || []);
        setVendors(vendorsData || []);
        setTeams(teamsData || []);
        setAssignments(assignedData || []);
      } catch (err) {
        setErrorMsg(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadAll();
  }, []);

  // Utility functions
  const projectById = (id) => projects.find((x) => x.id === id);
  const vendorById = (id) => vendors.find((x) => x.id === id);
  const teamById = (id) => teams.find((x) => x.id === id);

  const resetForm = () => {
    setSelectedAssignId(null);
    setProjectId("");
    setVendorId("");
    setTeamId("");
    setRole("");
    setNotes("");
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSelect = (a) => {
    setSelectedAssignId(a.id);
    setProjectId(a.project_id);
    setVendorId(a.vendor_id);
    setTeamId(a.team_id || "");
    setRole(a.role || "");
    setNotes(a.notes || "");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (!projectId || !vendorId) {
      setErrorMsg("Project and Vendor are required.");
      return;
    }

    setSaving(true);

    const payload = {
      project_id: projectId,
      vendor_id: vendorId,
      team_id: teamId || null,
      role: role || null,
      notes: notes || null,
    };

    try {
      if (isEditing) {
        const { error } = await supabase
          .from("project_vendor_teams")
          .update(payload)
          .eq("id", selectedAssignId);

        if (error) throw error;

        setSuccessMsg("Assignment updated successfully.");
      } else {
        const { error } = await supabase
          .from("project_vendor_teams")
          .insert([payload]);
        if (error) throw error;

        setSuccessMsg("Assignment created.");
      }

      // Reload assignments
      const { data: refreshed } = await supabase
        .from("project_vendor_teams")
        .select("*")
        .order("created_at", { ascending: false });

      setAssignments(refreshed || []);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedAssignId) return;
    if (!window.confirm("Are you sure you want to delete this assignment?")) return;

    setDeleting(true);

    try {
      const { error } = await supabase
        .from("project_vendor_teams")
        .delete()
        .eq("id", selectedAssignId);

      if (error) throw error;

      resetForm();

      const { data: refreshed } = await supabase
        .from("project_vendor_teams")
        .select("*")
        .order("created_at", { ascending: false });

      setAssignments(refreshed || []);
      setSuccessMsg("Assignment deleted.");
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const [search, setSearch] = useState("");
  const filteredAssignments = useMemo(() => {
    const s = search.toLowerCase();
    if (!s) return assignments;

    return assignments.filter((a) => {
      const p = projectById(a.project_id);
      const v = vendorById(a.vendor_id);
      const t = a.team_id ? teamById(a.team_id) : null;

      return (
        p?.name?.toLowerCase().includes(s) ||
        v?.name?.toLowerCase().includes(s) ||
        t?.team_name?.toLowerCase().includes(s)
      );
    });
  }, [assignments, search, projects, vendors, teams]);

  const vendorTeams = vendorId ? teams.filter((t) => t.vendor_id === vendorId) : [];

  return (
    <div className="page-grid" style={{ gridTemplateColumns: "0.8fr 1.2fr" }}>
      
      {/* LEFT SIDE — CARD LIST */}
      <div className="card">
        <div className="card-header">
          <div className="card-header-row">
            <div>
              <h2>Project ↔ Vendor/Teams</h2>
              <p>All teams assigned to projects.</p>
            </div>
            <button className="btn-primary" onClick={resetForm}>
              + New Link
            </button>
          </div>
        </div>

        <div className="card-body">

          {/* SEARCH */}
          <div className="form-group" style={{ marginBottom: 8 }}>
            <label>Search</label>
            <input
              type="text"
              placeholder="Search project / vendor / team"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {/* CARD LIST */}
          <div style={{ overflowY: "auto", flex: 1 }}>
            {filteredAssignments.map((a) => {
              const project = projectById(a.project_id);
              const vendor = vendorById(a.vendor_id);
              const team = a.team_id ? teamById(a.team_id) : null;

              return (
                <div
                  key={a.id}
                  onClick={() => handleSelect(a)}
                  style={{
                    padding: "12px",
                    marginBottom: "8px",
                    borderRadius: "10px",
                    cursor: "pointer",
                    background:
                      selectedAssignId === a.id
                        ? "rgba(34,197,94,0.20)"
                        : "rgba(255,255,255,0.03)",
                    border:
                      selectedAssignId === a.id
                        ? "1px solid rgba(34,197,94,0.6)"
                        : "1px solid rgba(255,255,255,0.04)",
                    boxShadow:
                      "0 0 6px rgba(0,0,0,0.35)"
                  }}
                >
                  <strong style={{ fontSize: "0.9rem" }}>
                    {project?.name || "Untitled Project"}
                  </strong>

                  <div style={{ marginTop: 3, opacity: 0.9 }}>
                    {vendor?.name || "Unknown Vendor"}
                    {team && <> · {team.team_name}</>}
                  </div>

                  {a.role && (
                    <div
                      style={{
                        marginTop: 5,
                        display: "inline-block",
                        padding: "2px 8px",
                        borderRadius: "6px",
                        fontSize: "0.75rem",
                        background: "rgba(59,130,246,0.2)",
                        border: "1px solid rgba(59,130,246,0.4)",
                        color: "#93c5fd"
                      }}
                    >
                      {a.role}
                    </div>
                  )}
                </div>
              );
            })}

            {!filteredAssignments.length && !loading && (
              <p style={{ opacity: 0.7 }}>No assignments yet.</p>
            )}
          </div>

        </div>
      </div>

      {/* RIGHT SIDE — FORM */}
      <div className="card">
        <div className="card-header">
          <h2>{isEditing ? "Edit Assignment" : "New Assignment"}</h2>
          <p>Link vendors & teams to a project.</p>
        </div>

        <div className="card-body">

          <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 10 }}>

            {/* PROJECT */}
            <div className="form-group">
              <label>Project</label>
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                <option value="">Select project…</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {/* VENDOR */}
            <div className="form-group">
              <label>Vendor</label>
              <select value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
                <option value="">Select vendor…</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>

            {/* TEAMS */}
            <div className="form-group">
              <label>Vendor Team (optional)</label>
              <select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                <option value="">No specific team</option>
                {vendorTeams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.team_name}
                  </option>
                ))}
              </select>
            </div>

            {/* ROLE */}
            <div className="form-group">
              <label>Role (optional)</label>
              <input
                type="text"
                placeholder="Primary, Backup, QA, Survey, Walk-test…"
                value={role}
                onChange={(e) => setRole(e.target.value)}
              />
            </div>

            {/* NOTES */}
            <div className="form-group">
              <label>Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {/* MESSAGES */}
            {(errorMsg || successMsg) && (
              <div
                style={{
                  padding: "8px",
                  borderRadius: "8px",
                  border: `1px solid ${
                    errorMsg ? "#f87171" : "rgba(34,197,94,0.6)"
                  }`,
                  background: errorMsg
                    ? "rgba(239,68,68,0.1)"
                    : "rgba(34,197,94,0.1)",
                  color: errorMsg ? "#fecaca" : "#bbf7d0",
                  fontSize: "0.8rem",
                }}
              >
                {errorMsg || successMsg}
              </div>
            )}

            {/* BUTTONS */}
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn-primary" disabled={saving}>
                {saving
                  ? isEditing
                    ? "Saving…"
                    : "Creating…"
                  : isEditing
                  ? "Save Changes"
                  : "Create Assignment"}
              </button>

              {isEditing && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={handleDelete}
                  disabled={deleting}
                >
                  {deleting ? "Deleting…" : "Delete"}
                </button>
              )}
            </div>

          </form>

        </div>
      </div>
    </div>
  );
}
