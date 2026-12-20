import PasswordRecoveryPage from "./pages/PasswordRecoveryPage.jsx";

import React, { Suspense, lazy, useState } from "react";
import { Link, Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { CustomerAccountProvider, useCustomerAccount } from "./CustomerAccount.jsx";
import { LETTERHEAD } from "./letterhead.js";
// Admin authentication: keep sign-in public and wrap every admin screen in the shared session guard.
import { LanguageProvider, useLanguage } from "./Language.jsx";
import AdminRoute from "./AdminRoute.jsx";
import PageMetadata from "./components/PageMetadata.jsx";
import HolidayNotice from "./components/HolidayNotice.jsx";

import MenuPage from "./pages/MenuPage.jsx";
const OrderConfirmation = lazy(() => import("./pages/OrderReceiptConfirmation.jsx"));
const AdminPage = lazy(() => import("./pages/AdminPage.jsx"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard.jsx"));
const AdminSectionPage = lazy(() => import("./pages/AdminSectionPage.jsx"));
const AdminLoginPage = lazy(() => import("./pages/AdminLoginPage.jsx"));
const PrivacyOrderingPage = lazy(() => import("./pages/PrivacyOrderingPage.jsx"));
const AboutPage = lazy(() => import("./pages/AboutPage.jsx"));
import ReviewsPage, { HeaderReviewsBadge, ReviewsModal } from "./pages/ReviewsPage.jsx";
const AboutManagementPage = lazy(() => import("./pages/AboutManagementPage.jsx"));
const FlyerManagement = lazy(() => import("./pages/FlyerManagement.jsx"));
const OrderNowPage = lazy(() => import("./pages/OrderNowPage.jsx"));
const WhatsAppOrderFormPage = lazy(() => import("./pages/WhatsAppOrderFormPage.jsx"));
const MyOrdersPage = lazy(() => import("./pages/MyOrdersPage.jsx"));
const CustomerAccountPage = lazy(() => import("./pages/CustomerAccountPage.jsx"));
const CustomerOffers = lazy(() => import("./pages/CustomerAccountPage.jsx").then((module) => ({ default: module.CustomerOffers })));
const CustomerProfile = lazy(() => import("./pages/CustomerAccountPage.jsx").then((module) => ({ default: module.CustomerProfile })));
const MemberRewards = lazy(() => import("./pages/CustomerAccountPage.jsx").then((module) => ({ default: module.MemberRewards })));

function Header({ onOpenReviews }) {
  const { language, setLanguage, t } = useLanguage();
  const { customer, signOut } = useCustomerAccount();
  const { pathname } = useLocation();
  // Admin session: same saved token that AdminRoute checks before opening the dashboard.
  let adminSignedIn = false;
  try { adminSignedIn = Boolean(sessionStorage.getItem("desiDawatAdminToken")); } catch { /* Storage may be unavailable. */ }

  if (pathname === "/order-form") return null;

  return (
    <header className="site-header" role="banner">
      <div className="brand-group">
      <Link
        to="/"
        className="brand"
      >
        <img
          src="/images/LOGO-160-v2.jpg"
          alt=""
          className="brand-logo"
          width="160"
          height="160"
          decoding="async"
        />

        <span className="brand-text">
          <strong>Desi Dawat</strong>
          <small>
            <span>{t("Perinteinen intialainen perhekeittiö · Oulu", "Traditional Indian Family Kitchen · Oulu")}</span>
          </small>
        </span>
      </Link>
      <HeaderReviewsBadge onOpen={onOpenReviews} />
      </div>

      <nav role="navigation" aria-label="Main navigation" className={customer ? "signed-in-navigation" : undefined}>
        <NavLink to="/" end>
          {t("Etusivu", "Home")}
        </NavLink>

        {adminSignedIn ? (
          <NavLink to="/admin">
            {t("Ylläpito", "Admin")}
          </NavLink>
        ) : !customer && (
          <NavLink to="/order-now">
            {t("Rekisteröitynyt asiakas", "Registered user")}
          </NavLink>
        )}

        {customer && (
          <>
            <span className="customer-header-greeting">{t("Hei", "Hi")}, {customer.customer_name}</span>
            <NavLink className="customer-header-profile" to="/order-now/profile">{t("Profiili", "Profile")}</NavLink>
            <button className="customer-header-logout" type="button" onClick={signOut}>{t("Kirjaudu ulos", "Log out")}</button>
          </>
        )}

        <label className="language-selector">
          <span>{t("Kieli", "Language")}</span>
          <select id="site-language" name="language" aria-label={t("Valitse kieli", "Select language")} value={language} onChange={(event) => setLanguage(event.target.value)}>
            <option value="fi">Suomi</option><option value="en">English</option>
          </select>
        </label>
      </nav>
    </header>
  );
}

export default function App() {
  return <LanguageProvider><CustomerAccountProvider><Storefront /></CustomerAccountProvider></LanguageProvider>;
}

function Storefront() {
  const { t } = useLanguage();
  const [reviewsOpen, setReviewsOpen] = useState(false);
  return (
    <div className="app-shell">
      <PageMetadata />
      <Header onOpenReviews={() => setReviewsOpen(true)} />
      <HolidayNotice />

      <main id="main-content" role="main">
        <Suspense fallback={<p className="notice" role="status">Loading page… / Ladataan sivua…</p>}>
        <Routes>
          <Route
            path="/"
            element={<MenuPage />}
          />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/reviews" element={<ReviewsPage />} />
          <Route path="/privacy-ordering" element={<PrivacyOrderingPage />} />
          <Route path="/menu-card" element={<FlyerManagement publicMode />} />
          <Route path="/order-form" element={<WhatsAppOrderFormPage />} />
          <Route path="/order-now" element={<OrderNowPage />} />
          <Route path="/order-now/guest" element={<Navigate to="/" replace state={{ checkoutAsGuest: true }} />} />
          <Route path="/order-now/forgot-password" element={<PasswordRecoveryPage key="forgot" />} />
          <Route path="/order-now/reset-password" element={<PasswordRecoveryPage key="reset" reset />} />
          <Route path="/order-now/login" element={<OrderNowPage mode="login" />} />
          <Route path="/order-now/sign-up" element={<OrderNowPage mode="sign-up" />} />
          <Route element={<CustomerAccountPage />}>
            <Route path="/order-now/account" element={<Navigate to="/order-now/offers" replace />} />
            <Route path="/order-now/offers" element={<CustomerOffers />} />
            <Route path="/order-now/profile" element={<CustomerProfile />} />
            <Route path="/order-now/rewards" element={<MemberRewards />} />
            <Route path="/order-now/my-orders" element={<MyOrdersPage />} />
          </Route>
<Route
  path="/order-confirmation"
  element={<OrderConfirmation />}
/>

          {/* Sign-in stays public; successful sign-in returns to the requested admin screen. */}
<Route path="/admin/login" element={<AdminLoginPage />} />

{/* Every dashboard, legacy console, and admin section requires a valid server-verified admin session. */}
<Route element={<AdminRoute />}>
  <Route path="/admin" element={<AdminDashboard />} />
  <Route path="/admin/about" element={<AboutManagementPage />} />
  <Route path="/admin/console" element={<AdminPage />} />
  <Route path="/admin/time" element={<AdminSectionPage />} />
  <Route path="/admin/inventory" element={<AdminSectionPage />} />
  <Route path="/admin/flyers" element={<AdminSectionPage />} />
  <Route path="/admin/menu" element={<AdminSectionPage />} />
  <Route path="/admin/rewards" element={<AdminSectionPage />} />
  <Route path="/admin/orders" element={<Navigate to="/admin/reports" replace />} />
  <Route path="/admin/customers" element={<AdminSectionPage />} />
  <Route path="/admin/reports" element={<AdminSectionPage />} />
  <Route path="/admin/documents" element={<AdminSectionPage />} />
</Route>

          <Route
            path="*"
            element={
              <div className="notice">
                Page not found.{" "}
                <Link to="/">Return to menu</Link>
              </div>
            }
          />
        </Routes>
        </Suspense>
      </main>

      <footer className="site-footer" role="contentinfo">
        <div className="site-footer-main">
          <section className="site-footer-brand" aria-label="Tietoa Desi Dawatista / About Desi Dawat">
            <Link to="/" className="site-footer-brand-link">
              <img src="/images/LOGO-160-v2.jpg" alt="" width="160" height="160" loading="lazy" decoding="async" />
              <span>{LETTERHEAD.name}</span>
            </Link>
            <p className="site-footer-business-details">
              {t("Myyjä", "Seller")}: Desi Dawat<br />
              {t("Y-tunnus", "Business ID")}: 3642889-3
            </p>
          </section>

          <nav className="site-footer-column" role="navigation" aria-label="Tutustu / Explore">
            <h2>{t("Tutustu", "Explore")}</h2>
            <Link to="/menu-card" target="_blank" rel="noopener noreferrer">{t("Ruokalista", "Menu card")}</Link>
            <Link to="/privacy-ordering">{t("Tietosuoja ja tilaaminen", "Privacy & Ordering")}</Link>
            <Link to="/about">{t("Meistä", "About us")}</Link>
            <Link to="/#allergens">{t("Allergeeniopas", "Allergen guide")}</Link>
          </nav>

          <section className="site-footer-column" aria-label="Yhteystiedot / Contact Desi Dawat">
            <h2>{t("Yhteystiedot", "Contact")}</h2>
            <a href={`tel:${LETTERHEAD.phone.replaceAll(" ", "")}`}>{t("Soita", "Call")} {LETTERHEAD.phone}</a>
            <a href={`mailto:${LETTERHEAD.email}`}>{t("Sähköposti", "Email")}: {LETTERHEAD.email}</a>
            <p>{LETTERHEAD.address}, {t("Suomi", "Finland")}</p>
          </section>

          <section className="site-footer-order">
            <h2>{t("Tilaa nyt", "Ready to order?")}</h2>
            <p>{t("Ota yhteyttä WhatsAppilla noutoa tai kotiinkuljetusta varten.", "Contact us on WhatsApp for pickup or home delivery.")}</p>
            <Link className="site-footer-order-link" to="/order-form">
              <svg className="whatsapp-brand-icon" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
                <path fill="currentColor" d="M16 2.5A13.4 13.4 0 0 0 4.45 22.7L2.6 29.45l6.92-1.81A13.4 13.4 0 1 0 16 2.5Zm0 24.3a10.8 10.8 0 0 1-5.5-1.5l-.4-.24-4.1 1.07 1.1-4-.27-.42A10.85 10.85 0 1 1 16 26.8Zm5.95-8.13c-.33-.17-1.93-.95-2.23-1.06-.3-.11-.51-.17-.72.17-.22.33-.83 1.05-1.01 1.27-.19.22-.37.25-.7.08-.33-.17-1.39-.51-2.65-1.62-.98-.87-1.63-1.94-1.82-2.27-.19-.33-.02-.51.14-.68.15-.15.33-.39.5-.58.16-.2.22-.33.33-.55.11-.22.06-.42-.03-.59-.08-.17-.72-1.74-.99-2.39-.26-.63-.53-.54-.72-.55h-.62c-.22 0-.58.08-.88.42-.3.33-1.16 1.13-1.16 2.76 0 1.63 1.19 3.2 1.35 3.42.17.22 2.34 3.58 5.67 5.02.79.34 1.41.55 1.89.7.79.25 1.51.21 2.08.13.63-.1 1.93-.79 2.2-1.55.28-.77.28-1.43.2-1.57-.08-.14-.3-.22-.63-.39Z"/>
              </svg>
              <span>{t("Tilaa WhatsAppilla", "Order on WhatsApp")}</span>
              <span className="site-footer-order-arrow" aria-hidden="true">↗</span>
            </Link>
            <button type="button" className="site-footer-review-cta" onClick={() => setReviewsOpen(true)}>
              <span className="footer-review-cta-text">{t("Jätäthän meille Google-arvostelun", "Please leave us a Google review")}</span>
              <span className="footer-review-stars" aria-hidden="true">★★★★★</span>
            </button>
          </section>
        </div>
        <div className="site-footer-bottom">
          <span>© {new Date().getFullYear()} Desi Dawat. {t("Kaikki oikeudet pidätetään", "All rights reserved")}.</span>
          <span>{t("Kasvisintialainen keittiö · Oulu, Suomi", "Vegetarian Indian Kitchen · Oulu, Finland")}</span>
        </div>
      </footer>
      <ReviewsModal open={reviewsOpen} onClose={() => setReviewsOpen(false)} />
    </div>
  );
}
