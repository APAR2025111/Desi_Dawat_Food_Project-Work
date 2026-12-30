import "../admin-styles.css";
import { useLanguage } from "../Language.jsx";

import React from "react";
// Admin dashboard sign-out navigation: return to the public sign-in page after clearing the saved token.
import { Link, useNavigate } from "react-router-dom";

const sections = [
  {
    title: "About Us Management",
    description: "Edit your story and upload photos or videos",
    icon: "\u25C6",
    path: "/admin/about",
  },
  {
    title: "Date and Time Management",
    description: "Opening hours, daily schedule and holiday closures",
    icon: "◷",
    path: "/admin/time",
  },
  {
    title: "Inventory Management",
    description: "Stock, expiry dates and reports",
    icon: "▦",
    path: "/admin/inventory",
  },
  {
    title: "Menu & Flyers",
    description: "Items, prices, availability, PDFs, flyers and QR codes",
    icon: "♨",
    path: "/admin/menu",
  },
  {
    title: "Rewards Management",
    description: "Set surprise reward cycles, add-on dishes and coupon validity",
    icon: "✦",
    path: "/admin/rewards",
  },
  {
    title: "Customer Management",
    description: "Customer profiles, order counts and lifetime value",
    icon: "♙",
    path: "/admin/customers",
  },
  {
    title: "Order & Receipt Management",
    description: "Print receipts and business reports",
    icon: "▤",
    path: "/admin/reports",
  },
  {
    title: "Document Management",
    description: "Store business records and draft documents with local AI",
    icon: "▧",
    path: "/admin/documents",
  },
];

export default function AdminDashboard() {
  const { ui } = useLanguage();
  const navigate = useNavigate();

  // Admin dashboard sign-out: end this browser session and go back to sign-in.
  function handleSignOut() {
    sessionStorage.removeItem("desiDawatAdminToken");
    navigate("/admin/login", { replace: true });
  }

  return (
    <div className="admin-dashboard">
      <section className="admin-dashboard-card">
        <header className="admin-dashboard-brand">
          <div>
            <h1>{ui("Welcome to Admin Dashboard")}</h1>
            <p>{ui("Manage your restaurant operations from one place.")}</p>
          </div>

          {/* Admin sign-out: keep the signed-in session control visible from the dashboard header. */}
          <button
            type="button"
            className="button button-outline admin-dashboard-signout"
            onClick={handleSignOut}
          >{ui("Sign out")}</button>
        </header>

        
 

        <div className="admin-dashboard-grid">
          {sections.map((section) => (
            <Link
              to={section.path}
              className="admin-dashboard-tile"
              key={section.path}
            >
              <span className="admin-dashboard-icon" aria-hidden="true">
                {ui(section.icon)}
              </span>

              <h3>{ui(section.title)}</h3>
              <p>{ui(section.description)}</p>
            </Link>
          ))}
        </div>

        <Link to="/" className="admin-dashboard-back">{ui("Return to customer menu")}</Link>

        {/* Admin console entry: the older full admin screen stays available as a small link at the bottom. */}
        <p className="admin-dashboard-legacy-link"><Link to="/admin/console">{ui("Open full admin console")}</Link></p>
      </section>
    </div>
  );
}
