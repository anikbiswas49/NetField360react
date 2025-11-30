// src/pages/VendorTeamsPage.jsx

import React, { useEffect, useMemo, useState } from "react";
import supabase from "../supabaseClient";
import "./PageCommon.css";

export default function VendorTeamsPage() {
  const [vendors, setVendors] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedId, setSelectedId] = useState(null);

  // Form fields
  const [vendorId, setVendorId] = useState("");
  const [teamName, setTeamName] = useState("");
  const [leadName, setLeadName] = useState("");
  const [leadPhone, setLeadPhone] = useState("");
  const [notes, setNotes] = useState("");

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [search, setSearch] = useState("");

  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const isEditing = !!selectedId;

  // Load vendors + teams
  useEffect(() => {
    async function loadAll() {
      setLoading(true);

      const [{ data: vendorsData }, { data: teamsData }] = await Promise.all([
        supabase.from("vendors").select("*").order("name", { ascending: true }),
        supabase
          .from("vendor_teams")
          .select("*")
          .order("created_at", { ascending: false }),
      ]);

      setVendors(vendorsData || []);
      setTeams(teamsData || []);
      setLoading(false);
    }

    loadAll();
  }, []);

  const resetForm = () => {
    setSelectedId(null);
    setVendorId("");
    setTeamName("");
    setLeadName("");
    setLeadPhone("");
    setNotes("");
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSelect = (team) => {
    setSelectedId(team.id);
    setVendorId(team.vendor_id);
    setTeamName(team.team_name);
    setLeadName(team.lead_name || "");
    setLeadPhone(team.lead_phone || "");
    setNotes(team.notes || "");
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (!vendorId || !teamName.trim()) {
      setErrorMsg("Vendor and Team Name are required.");
      return;
    }

    setSaving(true);

    const payload = {
      vendor_id: vendorId,
      team_name: teamName,
      lead_name: leadName,
      lead_phone: leadPhone,
      notes,
    };

    try {
      if (isEditing) {
        const { error } = await supabase
          .from("vendor_teams")
          .update(payload)
          .eq("id", selectedId);

        if (error) throw error;

        setSuccessMsg("Team updated successfully.");
      } else {
        const { error } = await supabase.from("vendor_teams").insert([payload]);
        if (error) throw error;

        setSuccessMsg("Team created successfully.");
      }

      const { data: refreshed } = await supabase
        .from("vendor_teams")
        .select("*")
        .order("created_at", { ascending: false });

      setTeams(refreshed || []);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!isEditing) return;
    if (!window.confirm("Are you sure you want to delete this team?")) return;

    setDeleting(true);

    try {
      const { error } = await supabase
        .from("vendor_teams")
        .delete()
        .eq("id", selectedId);

      if (error) throw error;

      resetForm();
      setSuccessMsg("Team deleted.");

      const { data: refreshed } = await supabase
        .from("vendor_teams")
        .select("*")
        .order("created_at", { ascending: false });

      setTeams(refreshed || []);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const filteredTeams = useMemo(() => {
    const s = search.toLowerCase();
    if (!s) return teams;

    return teams.filter(
      (t) =>
        t.team_name.toLowerCase().includes(s) ||
        t.lead_name?.toLowerCase().includes(s)
    );
  }, [teams, search]);

  return (
    <div className="page-grid" style={{ gridTemplateColumns: "0.8fr 1.2fr" }}>
      {/* LEFT LIST */}
      <div className="card">
        <div className="card-header">
          <div className="card-header-row">
            <div>
              <h2>Vendor Teams</h2>
              <p>Teams working under each vendor.</p>
            </div>
            <button className="btn-primary" onClick={resetForm}>
              + New Team
            </button>
          </div>
        </div>

        <div className="card-body">
          <div className="form-group">
            <label>Search</label>
            <input
              placeholder="Search team or lead..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <ul className="list-muted" style={{ overflowY: "auto", flex: 1 }}>
            {filteredTeams.map((t) => (
              <li
                key={t.id}
                onClick={() => handleSelect(t)}
                style={{
                  padding: "6px 8px",
                  cursor: "pointer",
                  borderRadius: 8,
                  marginBottom: 4,
                  background:
                    selectedId === t.id
                      ? "rgba(34,197,94,0.25)"
                      : "transparent",
                  border:
                    selectedId === t.id
                      ? "1px solid rgba(34,197,94,0.6)"
                      : "1px solid transparent",
                }}
              >
                <strong>{t.team_name}</strong>
                {t.lead_name && (
                  <div style={{ opacity: 0.7 }}>{t.lead_name}</div>
                )}
              </li>
            ))}

            {!loading && filteredTeams.length === 0 && (
              <li style={{ opacity: 0.7 }}>No teams found.</li>
            )}
          </ul>
        </div>
      </div>

      {/* RIGHT FORM */}
      <div className="card">
        <div className="card-header">
          <h2>{isEditing ? "Edit Team" : "New Team"}</h2>
          <p>Each vendor may have multiple teams.</p>
        </div>

        <div className="card-body">
          <form
            onSubmit={handleSave}
            style={{ display: "flex", flexDirection: "column", gap: 10 }}
          >
            <div className="form-group">
              <label>Vendor</label>
              <select
                value={vendorId}
                onChange={(e) => setVendorId(e.target.value)}
              >
                <option value="">Select vendor...</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Team Name</label>
              <input
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="e.g. Alaska North Crew"
              />
            </div>

            <div className="form-group">
              <label>Lead Name</label>
              <input
                value={leadName}
                onChange={(e) => setLeadName(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Lead Phone</label>
              <input
                value={leadPhone}
                onChange={(e) => setLeadPhone(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              ></textarea>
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
                }}
              >
                {errorMsg || successMsg}
              </div>
            )}

            <div style={{ display: "flex", gap: 8 }}>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving
                  ? isEditing
                    ? "Saving..."
                    : "Creating..."
                  : isEditing
                  ? "Save Changes"
                  : "Create Team"}
              </button>

              {isEditing && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={handleDelete}
                  disabled={deleting}
                >
                  {deleting ? "Deleting..." : "Delete"}
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
