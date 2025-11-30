import { Outlet, NavLink } from "react-router-dom";
import logo from "./assets/OOOTech_Logo.png"; // make sure this path is correct
import Sidebar from "./layout/Sidebar.jsx";

export default function Layout() {
  const sidebarBg = "#111827";
  const linkColor = "#e5e7eb";
  const activeBg = "#1f2937";
  const accent = "#22c55e";

  const baseLink = {
    padding: "10px 12px",
    borderRadius: "8px",
    textDecoration: "none",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    fontSize: "0.9rem",
    color: linkColor,
  };

  return (
    <div style={{ display: "flex", height: "100vh", width: "100vw" }}>
      {/* SIDEBAR */}
      <aside
        style={{
          width: 250,
          background: sidebarBg,
          padding: "18px 16px",
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        {/* Logo + brand */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            marginBottom: 10,
          }}
        >
          <img
            src={logo}
            alt="OOOTech logo"
            style={{
              height: 40,
              width: "auto",
              borderRadius: 6,
              background: "#fff",
              padding: "2px 4px",
            }}
          />
          <div>
            <div
              style={{
                fontWeight: 700,
                fontSize: "1rem",
                color: "#f9fafb",
              }}
            >
              OOOTech
            </div>
            <div
              style={{
                fontSize: "0.78rem",
                color: "#9ca3af",
              }}
            >
              Easy DT Planner
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <NavLink
            to="/"
            end
            style={({ isActive }) =>
              isActive
                ? {
                    ...baseLink,
                    background: activeBg,
                    borderLeft: `3px solid ${accent}`,
                    paddingLeft: 9,
                    fontWeight: 600,
                  }
                : baseLink
            }
          >
            📊 <span>Dashboard</span>
          </NavLink>

          <NavLink
            to="/map-data"
            style={({ isActive }) =>
              isActive
                ? {
                    ...baseLink,
                    background: activeBg,
                    borderLeft: `3px solid ${accent}`,
                    paddingLeft: 9,
                    fontWeight: 600,
                  }
                : baseLink
            }
          >
            🗺️ <span>Map Data Manager</span>
          </NavLink>

          <NavLink
            to="/routes"
            style={({ isActive }) =>
              isActive
                ? {
                    ...baseLink,
                    background: activeBg,
                    borderLeft: `3px solid ${accent}`,
                    paddingLeft: 9,
                    fontWeight: 600,
                  }
                : baseLink
            }
          >
            🧭 <span>Route Planner</span>
          </NavLink>
        </nav>

        {/* Footer */}
        <div
          style={{
            marginTop: "auto",
            fontSize: "0.75rem",
            color: "#9ca3af",
            borderTop: "1px solid #1f2933",
            paddingTop: 8,
          }}
        >
          <div>Online · Offline · Offshore</div>
          <a
            href="https://oootech.com"
            target="_blank"
            rel="noreferrer"
            style={{ color: accent, textDecoration: "none" }}
          >
            www.oootech.com
          </a>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main
        style={{
          flexGrow: 1,
          background: "#f3f4f6",
          height: "100%",
          overflow: "hidden",
        }}
      >
        <Outlet />
      </main>
    </div>
  );
}
