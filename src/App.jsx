// src/App.jsx

import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import MainLayout from "./layout/MainLayout.jsx";

import ImportGridPage from "./pages/ImportGridPage.jsx";
import CreateGridPage from "./pages/CreateGridPage.jsx";
import AutoRouteGeneratorPage from "./pages/AutoRouteGeneratorPage.jsx";
import LoadCellfilesPage from "./pages/LoadCellfilesPage.jsx";
import ProjectsPage from "./pages/ProjectsPage.jsx";
import VendorsPage from "./pages/VendorsPage.jsx";
import VendorTeamsPage from "./pages/VendorTeamsPage.jsx";
import ProjectVendorTeamsPage from "./pages/ProjectVendorTeamsPage.jsx";
import GridAssignmentsPage from "./pages/GridAssignmentsPage.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import supabase from "./supabaseClient";

function App() {
  return (
    <BrowserRouter>
      <MainLayout>
        <Routes>

          {/* Default landing page */}
          <Route path="/" element={<Dashboard />} />

          {/* Pages */}
          <Route path="/import-grid" element={<ImportGridPage />} />
          <Route path="/create-grid" element={<CreateGridPage />} />
          <Route path="/auto-route-generator" element={<AutoRouteGeneratorPage />} />
          <Route path="/load-cellfiles" element={<LoadCellfilesPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/vendors" element={<VendorsPage />} />
          <Route path="/vendor-teams" element={<VendorTeamsPage />} />
          <Route path="/project-vendor-teams" element={<ProjectVendorTeamsPage />} />
          <Route path="/grid-assignments" element={<GridAssignmentsPage />} />

          {/* Fallback redirect */}
          <Route path="*" element={<Navigate to="/" replace />} />

        </Routes>
      </MainLayout>
    </BrowserRouter>
  );
}

export default App;
