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
            {t("Liity etuohjelmaan", "Join Rewards")}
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
            <option value="fi">FI</option><option value="en">EN</option>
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
  const { pathname } = useLocation();
  const [reviewsOpen, setReviewsOpen] = useState(false);
  return (
    <div className="app-shell" data-admin-area={pathname === "/admin" || pathname.startsWith("/admin/") ? "true" : undefined}>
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
          <Route path="/order-now/sign-up" element={<OrderNowPage mode="sign-up" />} />{/* dd75 */}<Route path="/order-now/register" element={<Navigate to="/order-now/sign-up" replace />} />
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
                {t("Sivua ei löytynyt.", "Page not found.")}{" "}
                <Link to="/">{t("Palaa ruokalistalle", "Return to menu")}</Link>
              </div>
            }
          />
        </Routes>
        </Suspense>
      </main>

      {pathname !== "/order-form" && (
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

          <section className="site-footer-order site-footer-thanks">
            <h2>{t("Arvostamme suuresti, jos ehdit jättää meille arvostelun", "We appreciate your time to review us")}</h2>
            <a className="site-footer-review-btn" href="https://maps.app.goo.gl/m9tC7X394josP3Rr8" target="_blank" rel="noopener noreferrer"><span className="site-footer-google-g" aria-hidden="true" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 20, height: 20, borderRadius: "50%", background: "#ffffff", flexShrink: 0 }}><svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg></span>
              <span>{t("Jätä Google-arvostelu", "Leave a Google review")}</span>
              <span className="site-footer-review-stars" aria-hidden="true">★★★★★</span>
            </a>
          </section>
        </div>
        <div className="site-footer-bottom">
          <span>© {new Date().getFullYear()} Desi Dawat. {t("Kaikki oikeudet pidätetään", "All rights reserved")}.</span>
          <span>{t("Kasvisintialainen keittiö · Oulu, Suomi", "Vegetarian Indian Kitchen · Oulu, Finland")}</span>
        </div>
      </footer>
      )}
      <ReviewsModal open={reviewsOpen} onClose={() => setReviewsOpen(false)} />
    </div>
  );
}
