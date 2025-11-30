// src/pages/ProjectsPage.jsx

import React, { useEffect, useMemo, useState } from "react";
import supabase from "../supabaseClient";
import "./PageCommon.css";

function ProjectsPage() {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [selectedId, setSelectedId] = useState(null);

  // Form fields
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const isEditing = useMemo(() => !!selectedId, [selectedId]);

  // Load all projects
  useEffect(() => {
    async function loadProjects() {
      try {
        setLoading(true);
        setErrorMsg("");
        const { data, error } = await supabase
          .from("projects")
          .select("*")
          .order("created_at", { ascending: false });

        if (error) {
          console.error("Error loading projects:", error);
          setErrorMsg(error.message);
          return;
        }

        setProjects(data || []);

        // Auto-select first project
        if (data && data.length > 0) {
          const p = data[0];
          setSelectedId(p.id);
          setName(p.name || "");
          setDescription(p.description || "");
          setStartDate(p.start_date || "");
          setEndDate(p.end_date || "");
        }
      } catch (err) {
        console.error("Unexpected error loading projects:", err);
        setErrorMsg(String(err.message || err));
      } finally {
        setLoading(false);
      }
    }

    loadProjects();
  }, []);

  // Helper: reset form to blank (for new project)
  const resetForm = () => {
    setSelectedId(null);
    setName("");
    setDescription("");
    setStartDate("");
    setEndDate("");
    setErrorMsg("");
    setSuccessMsg("");
  };

  // When clicking a project in the list
  const handleSelectProject = (project) => {
    setSelectedId(project.id);
    setName(project.name || "");
    setDescription(project.description || "");
    setStartDate(project.start_date || "");
    setEndDate(project.end_date || "");
    setErrorMsg("");
    setSuccessMsg("");
  };

  // Save (create or update)
  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (!name.trim()) {
      setErrorMsg("Project name is required.");
      return;
    }

    try {
      setSaving(true);

      if (isEditing) {
        const { error } = await supabase
          .from("projects")
          .update({
            name: name.trim(),
            description: description.trim(),
            start_date: startDate || null,
            end_date: endDate || null,
          })
          .eq("id", selectedId);

        if (error) {
          console.error("Error updating project:", error);
          setErrorMsg(error.message);
          return;
        }

        setSuccessMsg("Project updated successfully.");
      } else {
        const { data, error } = await supabase
          .from("projects")
          .insert([
            {
              name: name.trim(),
              description: description.trim(),
              start_date: startDate || null,
              end_date: endDate || null,
            },
          ])
          .select()
          .single();

        if (error) {
          console.error("Error creating project:", error);
          setErrorMsg(error.message);
          return;
        }

        setSuccessMsg("Project created successfully.");
        setSelectedId(data.id);
      }

      // Refresh list
      const { data: refreshed, error: reloadErr } = await supabase
        .from("projects")
        .select("*")
        .order("created_at", { ascending: false });

      if (!reloadErr && refreshed) {
        setProjects(refreshed);
      }
    } catch (err) {
      console.error("Unexpected error saving project:", err);
      setErrorMsg(String(err.message || err));
    } finally {
      setSaving(false);
    }
  };

  // Delete project
  const handleDelete = async () => {
    if (!isEditing) return;
    if (!window.confirm("Are you sure you want to delete this project?")) {
      return;
    }

    try {
      setDeleting(true);
      setErrorMsg("");
      setSuccessMsg("");

      const { error } = await supabase
        .from("projects")
        .delete()
        .eq("id", selectedId);

      if (error) {
        console.error("Error deleting project:", error);
        setErrorMsg(error.message);
        return;
      }

      setSuccessMsg("Project deleted.");
      resetForm();

      // Refresh list
      const { data: refreshed, error: reloadErr } = await supabase
        .from("projects")
        .select("*")
        .order("created_at", { ascending: false });

      if (!reloadErr && refreshed) {
        setProjects(refreshed);
      }
    } catch (err) {
      console.error("Unexpected error deleting project:", err);
      setErrorMsg(String(err.message || err));
    } finally {
      setDeleting(false);
    }
  };

  // Simple search/filter over projects (by name)
  const [search, setSearch] = useState("");
  const filteredProjects = useMemo(() => {
    const s = search.toLowerCase();
    if (!s) return projects;
    return projects.filter(
      (p) =>
        p.name?.toLowerCase().includes(s) ||
        p.description?.toLowerCase().includes(s)
    );
  }, [projects, search]);

  return (
    <div
      className="page-grid"
      style={{ gridTemplateColumns: "minmax(0, 0.9fr) minmax(0, 1.1fr)" }}
    >
      {/* LEFT: Projects list */}
      <div className="card">
        <div className="card-header">
          <div className="card-header-row">
            <div>
              <h2>Projects</h2>
              <p>Manage drive-test projects and high-level planning.</p>
            </div>
            <button
              type="button"
              className="btn-primary"
              onClick={resetForm}
              style={{ fontSize: "0.8rem", padding: "6px 12px" }}
            >
              + New Project
            </button>
          </div>
        </div>

        <div className="card-body">
          <div
            className="form-group"
            style={{ marginBottom: 8, fontSize: "0.8rem" }}
          >
            <label>Search</label>
            <input
              type="text"
              placeholder="Search by name or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div
            style={{
              borderRadius: 10,
              border: "1px solid rgba(55,65,81,0.7)",
              background: "rgba(15,23,42,0.85)",
              padding: 6,
              height: "calc(100% - 50px)",
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
            }}
          >
            <div
              style={{
                fontSize: "0.75rem",
                color: "var(--text-soft)",
                marginBottom: 4,
              }}
            >
              {loading
                ? "Loading projects..."
                : `Showing ${filteredProjects.length} of ${projects.length} projects`}
            </div>

            <ul
              className="list-muted"
              style={{
                margin: 0,
                paddingRight: 5,
                overflowY: "auto",
                flex: 1,
                minHeight: 0,
              }}
            >
              {filteredProjects.map((p) => (
                <li
                  key={p.id}
                  onClick={() => handleSelectProject(p)}
                  style={{
                    padding: "6px 8px",
                    cursor: "pointer",
                    borderRadius: 8,
                    marginBottom: 4,
                    fontSize: "0.8rem",
                    background:
                      selectedId === p.id
                        ? "rgba(34,197,94,0.25)"
                        : "transparent",
                    border:
                      selectedId === p.id
                        ? "1px solid rgba(34,197,94,0.6)"
                        : "1px solid transparent",
                  }}
                >
                  <strong>{p.name}</strong>
                  <div style={{ opacity: 0.7 }}>
                    {p.start_date || "No start"} – {p.end_date || "No end"}
                  </div>
                  {p.description && (
                    <div
                      style={{
                        opacity: 0.65,
                        fontSize: "0.75rem",
                        marginTop: 2,
                      }}
                    >
                      {p.description}
                    </div>
                  )}
                </li>
              ))}

              {!loading && filteredProjects.length === 0 && (
                <li style={{ opacity: 0.7, fontSize: "0.8rem" }}>
                  No projects found. Click “+ New Project” to create one.
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>

      {/* RIGHT: Project details / form */}
      <div className="card">
        <div className="card-header">
          <h2>{isEditing ? "Edit Project" : "New Project"}</h2>
          <p style={{ fontSize: "0.8rem" }}>
            Define project details. Later phases will link projects to vendors,
            grids, and route assignments.
          </p>
        </div>

        <div className="card-body">
          <form
            onSubmit={handleSave}
            style={{ display: "flex", flexDirection: "column", gap: 10 }}
          >
            <div className="form-group">
              <label>Project name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Alaska Summer 2026 – GCI 5G Expansion"
              />
            </div>

            <div className="form-group">
              <label>Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short summary, objectives, or notes…"
              />
            </div>

            <div
              className="form-group-inline"
              style={{ gridTemplateColumns: "1fr 1fr" }}
            >
              <div className="form-group">
                <label>Start date</label>
                <input
                  type="date"
                  value={startDate || ""}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label>End date</label>
                <input
                  type="date"
                  value={endDate || ""}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>

            {/* Status messages */}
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
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: 4,
                gap: 8,
              }}
            >
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={saving}
                  style={{ padding: "6px 14px", fontSize: "0.82rem" }}
                >
                  {saving
                    ? isEditing
                      ? "Saving..."
                      : "Creating..."
                    : isEditing
                    ? "Save changes"
                    : "Create project"}
                </button>

                {isEditing && (
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ padding: "6px 12px", fontSize: "0.8rem" }}
                    onClick={handleDelete}
                    disabled={deleting}
                  >
                    {deleting ? "Deleting..." : "Delete"}
                  </button>
                )}
              </div>

              {isEditing && (
                <span
                  style={{
                    fontSize: "0.75rem",
                    opacity: 0.7,
                  }}
                >
                  Created:{" "}
                  {
                    projects.find((p) => p.id === selectedId)?.created_at?.split(
                      "T"
                    )[0]
                  }
                </span>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

export default ProjectsPage;
