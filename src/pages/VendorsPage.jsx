// src/pages/VendorsPage.jsx

import React, { useEffect, useMemo, useState } from "react";
import supabase from "../supabaseClient";
import "./PageCommon.css";

export default function VendorsPage() {
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [selectedId, setSelectedId] = useState(null);

  // Vendor form
  const [name, setName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");

  const isEditing = !!selectedId;

  // Load vendors
  useEffect(() => {
    async function loadVendors() {
      try {
        setLoading(true);
        const { data, error } = await supabase
          .from("vendors")
          .select("*")
          .order("created_at", { ascending: false });

        if (error) throw error;

        setVendors(data || []);

        // Auto-select first vendor
        if (data && data.length > 0) {
          const v = data[0];
          setSelectedId(v.id);
          setName(v.name);
          setContactPerson(v.contact_person || "");
          setPhone(v.phone || "");
          setEmail(v.email || "");
          setNotes(v.notes || "");
        }
      } catch (err) {
        setErrorMsg(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadVendors();
  }, []);

  const resetForm = () => {
    setSelectedId(null);
    setName("");
    setContactPerson("");
    setPhone("");
    setEmail("");
    setNotes("");
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSelect = (v) => {
    setSelectedId(v.id);
    setName(v.name);
    setContactPerson(v.contact_person || "");
    setPhone(v.phone || "");
    setEmail(v.email || "");
    setNotes(v.notes || "");
    setErrorMsg("");
    setSuccessMsg("");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (!name.trim()) {
      setErrorMsg("Vendor name is required.");
      return;
    }

    try {
      setSaving(true);

      if (isEditing) {
        const { error } = await supabase
          .from("vendors")
          .update({
            name,
            contact_person: contactPerson,
            phone,
            email,
            notes,
          })
          .eq("id", selectedId);

        if (error) throw error;
        setSuccessMsg("Vendor updated successfully.");
      } else {
        const { data, error } = await supabase
          .from("vendors")
          .insert([
            {
              name,
              contact_person: contactPerson,
              phone,
              email,
              notes,
            },
          ])
          .select()
          .single();

        if (error) throw error;
        setSelectedId(data.id);
        setSuccessMsg("Vendor created successfully.");
      }

      // Reload list
      const { data: refreshed } = await supabase
        .from("vendors")
        .select("*")
        .order("created_at", { ascending: false });

      setVendors(refreshed || []);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedId) return;

    if (!window.confirm("Are you sure you want to delete this vendor?"))
      return;

    try {
      setDeleting(true);
      const { error } = await supabase
        .from("vendors")
        .delete()
        .eq("id", selectedId);

      if (error) throw error;

      setSuccessMsg("Vendor deleted.");
      resetForm();

      // Reload
      const { data: refreshed } = await supabase
        .from("vendors")
        .select("*")
        .order("created_at", { ascending: false });

      setVendors(refreshed || []);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setDeleting(false);
    }
  };

  // Search
  const [search, setSearch] = useState("");
  const filtered = useMemo(() => {
    const s = search.toLowerCase();
    if (!s) return vendors;
    return vendors.filter(
      (v) =>
        v.name.toLowerCase().includes(s) ||
        v.contact_person?.toLowerCase().includes(s)
    );
  }, [vendors, search]);

  return (
    <div
      className="page-grid"
      style={{ gridTemplateColumns: "0.9fr 1.1fr" }}
    >
      {/* LEFT: Vendor list */}
      <div className="card">
        <div className="card-header">
          <div className="card-header-row">
            <div>
              <h2>Vendors</h2>
              <p>Approved partners who execute field & drive-test work.</p>
            </div>
            <button className="btn-primary" onClick={resetForm}>
              + New Vendor
            </button>
          </div>
        </div>

        <div className="card-body">
          <div className="form-group" style={{ marginBottom: 8 }}>
            <label>Search</label>
            <input
              placeholder="Search vendor..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <ul
            className="list-muted"
            style={{
              paddingRight: 5,
              overflowY: "auto",
              flex: 1,
              minHeight: 0,
            }}
          >
            {filtered.map((v) => (
              <li
                key={v.id}
                onClick={() => handleSelect(v)}
                style={{
                  padding: "6px 8px",
                  cursor: "pointer",
                  borderRadius: 8,
                  marginBottom: 4,
                  fontSize: "0.8rem",
                  background:
                    selectedId === v.id
                      ? "rgba(34,197,94,0.25)"
                      : "transparent",
                  border:
                    selectedId === v.id
                      ? "1px solid rgba(34,197,94,0.6)"
                      : "1px solid transparent",
                }}
              >
                <strong>{v.name}</strong>
                {v.contact_person && (
                  <div style={{ opacity: 0.7 }}>{v.contact_person}</div>
                )}
                {v.phone && (
                  <div style={{ opacity: 0.65, fontSize: "0.75rem" }}>
                    {v.phone}
                  </div>
                )}
              </li>
            ))}

            {!loading && filtered.length === 0 && (
              <li style={{ opacity: 0.7 }}>No vendors found.</li>
            )}
          </ul>
        </div>
      </div>

      {/* RIGHT: Vendor Form */}
      <div className="card">
        <div className="card-header">
          <h2>{isEditing ? "Edit Vendor" : "New Vendor"}</h2>
          <p style={{ fontSize: "0.8rem" }}>
            Add and manage telecom partners, subcontractors, or engineering
            vendors.
          </p>
        </div>

        <div className="card-body">
          <form
            onSubmit={handleSave}
            style={{ display: "flex", flexDirection: "column", gap: 10 }}
          >
            <div className="form-group">
              <label>Vendor Name</label>
              <input
                type="text"
                placeholder="e.g. Meritech, AST, TekCom..."
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Contact Person</label>
              <input
                type="text"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label>Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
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

            <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
              <button
                type="submit"
                className="btn-primary"
                disabled={saving}
              >
                {saving
                  ? isEditing
                    ? "Saving..."
                    : "Creating..."
                  : isEditing
                  ? "Save changes"
                  : "Create vendor"}
              </button>

              {isEditing && (
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={deleting}
                  onClick={handleDelete}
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
