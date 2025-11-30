import { Link } from "react-router-dom";

export default function Navbar() {
  return (
    <nav style={{ padding: "12px", background: "#1565c0", color: "white" }}>
      <Link to="/" style={{ marginRight: "20px", color: "#fff" }}>
        Dashboard
      </Link>

      <Link to="/map" style={{ color: "#fff" }}>
        Map
      </Link>
    </nav>
  );
}
