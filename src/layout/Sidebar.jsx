// src/layout/Sidebar.jsx

import React from "react";
import { NavLink } from "react-router-dom";
import "./MainLayout.css";

function Sidebar() {
  const navItems = [
    // FIRST ITEM — DASHBOARD
    { sectionTitle: "DASHBOARD" },
	
	{ 
	  label: "Dashboard-Overview",
      to: "/",
    },

    // MAP DATA MANAGER SECTION
    { sectionTitle: "MAP DATA MANAGER" },

    {
      label: "Import Grid",
      to: "/import-grid",
    },
    {
      label: "Create Grid",
      to: "/create-grid",
    },
    {
      label: "Auto Route Generator",
      to: "/auto-route-generator",
    },
    {
      label: "Load Cellfiles",
      to: "/load-cellfiles",
    },

    // PROJECT MANAGEMENT SECTION
    { sectionTitle: "PROJECT MANAGEMENT" },

    {
      label: "Projects",
      to: "/projects",
    },
    {
      label: "Vendors",
      to: "/vendors",
    },
    {
      label: "Vendor Teams",
      to: "/vendor-teams",
    },
    {
      label: "Project ↔ Vendor/Teams",
      to: "/project-vendor-teams",
    },
    {
      label: "Grid Assignments",
      to: "/grid-assignments",
    },
  ];

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="sidebar-title">TNSS EASY DT PLANNER</div>
      </div>

      <nav className="sidebar-nav">
        {navItems.map((item, idx) => (
          <React.Fragment key={idx}>

            {/* Section Titles */}
            {item.sectionTitle && (
              <div className="sidebar-section-label">
                {item.sectionTitle}
              </div>
            )}

            {/* Navigation Links */}
            {!item.sectionTitle && (
              <NavLink
                to={item.to}
                className={({ isActive }) =>
                  "sidebar-link" + (isActive ? " sidebar-link-active" : "")
                }
              >
                <span>{item.label}</span>
              </NavLink>
            )}

          </React.Fragment>
        ))}
      </nav>
    </aside>
  );
}

export default Sidebar;
