// src/layout/MainLayout.jsx

import React from "react";
import { useLocation } from "react-router-dom";
import "./MainLayout.css";
import Sidebar from "./Sidebar.jsx";

export default function MainLayout({ children }) {
  const location = useLocation();

  const getHeader = () => {
	  
	if (location.pathname === "/" || location.pathname.startsWith("/dashboard")) {
	  return {
		title: "Dashboard",
        subtitle: "High-level overview of all projects and field activities."
	  };
	}

	  
	if (location.pathname.startsWith("/grid-assignments")) {
	  return {
		title: "Grid Assignments",
		subtitle: "Assign grids to vendor teams and track status."
	  };
	}
	  
    if (location.pathname.startsWith("/projects")) {
      return {
        title: "Project Manager",
        subtitle: "Create, edit, and manage drive-test projects.",
      };
    }

    if (location.pathname.startsWith("/vendors")) {
      return {
        title: "Vendors",
        subtitle: "Manage approved vendors and subcontractor companies.",
      };
    }

    if (location.pathname.startsWith("/vendor-teams")) {
      return {
        title: "Vendor Teams",
        subtitle: "Teams working under each vendor.",
      };
    }
	
	if (location.pathname.startsWith("/project-vendor-teams")) {
	  return {
       title: "Project ↔ Vendor/Teams",
       subtitle: "Assign vendors and teams to projects."
      };
    }


    if (location.pathname.startsWith("/import-grid")) {
      return {
        title: "Map Data Manager",
        subtitle: "Import grids, validate data, and manage map layers.",
      };
    }

    if (location.pathname.startsWith("/create-grid")) {
      return {
        title: "Grid Creator",
        subtitle: "Draw new grids and save them to the database.",
      };
    }

    if (location.pathname.startsWith("/auto-route-generator")) {
      return {
        title: "Auto Route Generator",
        subtitle: "Generate drive-test routes automatically.",
      };
    }

    if (location.pathname.startsWith("/load-cellfiles")) {
      return {
        title: "Cellfile Loader",
        subtitle: "Upload and manage market cellfiles.",
      };
    }

    // default fallback
    return {
      title: "Map Data Manager",
      subtitle: "Manage grids, routes, and associated datasets.",
    };
  };

  const header = getHeader();

  return (
    <div className="app-shell">
      <Sidebar />

      <main className="main-content">
        <header className="main-header">
          <div>
            <h1 className="page-title">{header.title}</h1>
            <p className="page-subtitle">{header.subtitle}</p>
          </div>
        </header>

        <section className="page-body">
          {children}
        </section>
      </main>
    </div>
  );
}
