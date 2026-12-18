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
    title: "Flyer Management",
    description: "Create and print menu flyers",
    icon: "▧",
    path: "/admin/flyers",
  },
  {
    title: "Menu Management",
    description: "Items, prices, photos and availability",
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

        
 

        {/* Admin console entry: keep the existing management tools available after sign-in. */}
        <Link to="/admin/console" className="button button-primary">{ui("Open full admin console")}</Link>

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
      </section>
    </div>
  );
}
