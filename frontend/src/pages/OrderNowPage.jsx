import React, { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { loginCustomer, registerCustomer } from "../api.js";
import { useCustomerAccount } from "../CustomerAccount.jsx";
import { useLanguage } from "../Language.jsx";
import TurnstileWidget from "../components/TurnstileWidget.jsx";

function RewardsHub() { /* dd75 */
const { t } = useLanguage();
const [more, setMore] = useState(false);
const join = () => {
const box = document.getElementById("dd75-join-options");
if (!box) return;
box.scrollIntoView({ behavior: "smooth", block: "start" });
const link = box.querySelector("a.order-entry-login-button");
if (link) link.focus({ preventScroll: true });
};
return (
<>
<header className="dd75-banner">
<h1 id="order-now-title">{t("Etuohjelma", "Rewards Hub")}</h1>
<p>{t("Kaikki Desi Dawatin jäsenedut yhdessä paikassa.", "All of your Desi Dawat perks and rewards in one place.")}</p>
</header>
<div className="dd75-stage">
<article className="dd75-card">
<h2>{t("Desi Dawat -kanta-asiakkaat", "Desi Dawat Regulars")}</h2>
<p className="dd75-sub">{t("Tilaa suosikkiannoksesi ja nauti kanta-asiakkaan eduista.", "Order your favourite home-cooked dishes and unlock exclusive member perks.")}</p>
<div className="dd75-polaroids" aria-hidden="true">
{["butter-paneer-masala", "paneer-tikka-masala", "dal-makhani", "dahi-vada-6pcs"].map((name) => <img key={name} src={"/images/order-menu/" + name + ".jpg"} alt="" loading="lazy" width="240" height="240" />)}
</div>
<ul className="dd75-perks">
<li><span aria-hidden="true">✦</span><span>{t("10 % alennus ensimmäisestä kirjautuneena tehdystä ruokatilauksesta", "10% off your first signed-in food order")}</span></li>
<li><span aria-hidden="true">✦</span><span>{t("10 % alennus ruoasta kerran vuodessa syntymäpäiväviikollasi", "10% off food once a year during your birthday week")}</span></li>
<li><span aria-hidden="true">✦</span><span>{t("Yllätysedut etuun oikeuttavista valmiista tilauksista: alennuksia jopa 10 % tai ilmainen lisäannos", "Surprise Rewards on qualifying completed orders: discounts up to 10% or a free add-on dish")}</span></li>
</ul>
<button type="button" className="dd75-join" onClick={join}>{t("Kirjaudu ja liity", "Sign in to join")}</button>
<button type="button" className="dd75-more" aria-expanded={more} aria-controls="dd75-how" onClick={() => setMore((v) => !v)}>{t("Lue lisää", "Learn more")}</button>
{more && (
<div className="dd75-how" id="dd75-how">
<h3>{t("Näin Desi Dawatin edut toimivat", "How Desi Dawat Rewards works")}</h3>
<p><strong>{t("Kertaluonteinen 10 %:n rekisteröitymisetu", "One-time 10% sign-up offer")}</strong>{" — "}{t("Käytettävissä seuraavalla kirjautuneena tekemälläsi tilauksella. Koskee ruokaa.", "Available on your next signed-in order. Applies to food.")}</p>
<p><strong>{t("Syntymäpäiväviikon tarjous", "Birthday-week offer")}</strong>{" — "}{t("10 %:n alennus ruoasta yhdellä tilauksella syntymäpäiväviikollasi kerran vuodessa. Lisää syntymäaikasi tilillesi.", "10% off food on one order during your birthday week, once a year. Add your date of birth to your account.")}</p>
<p><strong>{t("Yllätysetu", "Surprise reward")}</strong>{" — "}{t("Jokainen loppuun toimitettu, kirjautuneena tehty tilaus, jonka ruokien välisumma on yli 30 €, tuo yhden yllätysedun: 1–10 %:n alennuksen tai ilmaisen lisäannoksen. Kuponki on oletuksena voimassa 15 päivää.", "Each completed signed-in order with a food subtotal over €30 earns one surprise reward: 1–10% off or a free add-on dish. Each coupon is valid for 15 days by default.")}</p>
</div>
)}
</article>
</div>
</>
);
}
export default function OrderNowPage({ mode = "choose" }) {
  const { ui } = useLanguage();
  const { customer, isChecking } = useCustomerAccount();
  const { t } = useLanguage();

  // A signed-in admin goes straight to the admin dashboard instead of seeing the customer/admin login again.
  let adminSignedIn = false;
  try { adminSignedIn = Boolean(sessionStorage.getItem("desiDawatAdminToken")); } catch { /* Storage may be unavailable. */ }
  if (adminSignedIn) return <Navigate to="/admin" replace />;
  if (mode === "login" || mode === "sign-up") {
    return mode === "sign-up" ? <CustomerSignUp /> : <CustomerLogin />;
  }
  if (customer) return <Navigate to="/" replace />;
  if (isChecking) return <p className="notice" role="status">{ui(t("Tarkistetaan asiakastiliä…", "Checking your account…"))}</p>;

  return (
    <div className="dd75-hub"><RewardsHub /><section id="dd75-join-options" className="order-entry-page order-entry-member-page" aria-labelledby="dd75-join-title">
      <p className="eyebrow"><span className="order-entry-member-sparkle" aria-hidden="true">✦</span>{ui("DESI DAWAT · OULU ·")}{ui(t("ASIAKASTILI", "MEMBER ACCESS"))}</p>
      <h2 id="dd75-join-title" className="dd75-join-title">{ui(t("Kirjaudu sisään tai luo asiakastili", "Sign in or create an account"))}</h2>
      <p className="order-entry-member-intro">{ui(t("Kirjaudu sisään tai luo asiakastili.", "Log in or create an account."))}</p>
      <div className="order-entry-member-columns">
        <article className="order-entry-member-card order-entry-login-card">
          <span className="order-entry-member-kicker">{ui(t("ONKO SINULLA JO TILI?", "ALREADY A MEMBER?"))}</span>
          <h2>{ui(t("Kirjaudu sisään", "Log in"))}</h2>
          <p>{ui(t("Näe jäsenetusi ja hallitse tilauksiasi.", "See your member offers and manage your orders."))}</p>
          <Link className="button order-entry-login-button" to="/order-now/login">{ui(t("Kirjaudu sisään", "Log in to your account"))}<b aria-hidden="true">→</b></Link>
        </article>
        <article className="order-entry-member-card order-entry-register-card">
          <div className="order-entry-register-copy">
            <span className="order-entry-member-kicker">{ui(t("UUSI ASIAKAS?", "NEW CUSTOMER?"))}</span>
            <h2>{ui(t("Luo asiakastili", "Create an account"))}</h2>
            <p>{ui(t("Rekisteröidy ja nauti asiakaseduista.", "Register to enjoy customer benefits."))}</p>
            <Link className="button button-secondary order-entry-register-button" to="/order-now/sign-up">{ui(t("Luo asiakastili", "Create account"))}</Link>
          </div>
          <div className="order-entry-member-benefits" aria-label={t("Rekisteröitymisen edut", "Registration benefits")}>
            <div><span aria-hidden="true">✦</span><p><strong>{ui(t("Ravintolan tarjoukset", "Restaurant offers"))}</strong></p></div>
            <div><span aria-hidden="true">♡</span><p><strong>{ui(t("Jäsenedut ja palkinnot", "Member rewards"))}</strong></p></div>
            <div><span aria-hidden="true">✓</span><p><strong>{ui(t("Helppo uudelleentilaus", "Easy reordering"))}</strong></p></div>
          </div>
        </article>
      </div>
    </section></div>
  );
}

function CustomerSignUp() {
  const { ui } = useLanguage();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [createdCustomer, setCreatedCustomer] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const form = event.currentTarget;
    const values = new FormData(form);
    const password = String(values.get("password") || "");
    const passwordConfirmation = String(values.get("password_confirmation") || "");

    if (password !== passwordConfirmation) {
      setError("The passwords do not match. Please check them and try again.");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await registerCustomer({
        customer_name: String(values.get("customer_name") || "").trim(),
        customer_phone: String(values.get("customer_phone") || "").trim(),
        email: String(values.get("email") || "").trim(),
        password,
        delivery_address: String(values.get("delivery_address") || "").trim(),
      });
      setCreatedCustomer(result.customer);
      form.reset();
    } catch (requestError) {
      setError(requestError.message || "We could not create your account. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (createdCustomer) {
    return (
      <section className="order-entry-page" aria-labelledby="customer-access-title">
        <p className="eyebrow">{ui("Customer account")}</p>
        <h1 id="customer-access-title">{ui("Your account is ready")}</h1>
        <p>{ui("Welcome,")} {createdCustomer.customer_name}{ui(". Your account has been created successfully.")}</p>
        <p className="order-entry-note">{ui("You can now log in with your email and password.")}</p>
        <div className="order-entry-form-actions">
          <Link className="button" to="/order-now/login">{ui("Log in")}</Link>
          <Link className="button" to="/">{ui("Explore the menu")}</Link>
          <Link className="button button-secondary" to="/order-now">{ui("Back to order options")}</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="order-entry-page order-entry-signup" aria-labelledby="customer-access-title">
      <p className="eyebrow">{ui("Customer account")}</p>
      <h1 id="customer-access-title">{ui("Create your account")}</h1>
      <p>{ui("Join Desi Dawat to enjoy registered-customer benefits and a smoother checkout.")}</p>

      <form className="customer-signup-form" onSubmit={handleSubmit}>
        <label>{ui("Full name")}<input name="customer_name" type="text" autoComplete="name" minLength={2} maxLength={120} required />
        </label>
        <label>{ui("Phone number")}<input name="customer_phone" type="tel" autoComplete="tel" minLength={7} maxLength={30} required />
        </label>
        <label>{ui("Email address")}<input name="email" type="email" autoComplete="email" maxLength={254} required />
        </label>
        <label>{ui("Delivery address")} <span className="customer-signup-optional">{ui("(optional)")}</span>
          <textarea name="delivery_address" autoComplete="street-address" maxLength={500} rows={3} />
          <small className="customer-signup-optional">{ui("If you add one, we’ll save it to your account and use it to prefill future delivery orders. You can change it anytime.")}</small>
        </label>
        <label>{ui("Password")}<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
          <small>{ui("Use at least 8 characters.")}</small>
        </label>
        <label>{ui("Confirm password")}<input name="password_confirmation" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
        </label>

        <p className="privacy-inline-link"><Link to="/privacy-ordering" target="_blank" rel="noopener noreferrer">{ui("Privacy & Ordering")}</Link></p>
        {error && <p className="customer-signup-message customer-signup-error" role="alert">{ui(error)}</p>}

        <div className="order-entry-form-actions">
          <button className="button" type="submit" disabled={isSubmitting}>
            {ui(isSubmitting ? "Creating account…" : "Create account")}
          </button>
          <Link className="button button-secondary" to="/order-now">{ui("Cancel")}</Link>
        </div>
      </form>

      <p className="order-entry-back"><Link to="/order-now">{ui("Back to account options")}</Link></p>
    </section>
  );
}

function CustomerLogin() {
  const { ui } = useLanguage();
  const { language, t } = useLanguage();
  const { customer, isChecking, signIn } = useCustomerAccount();
  const navigate = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    const token = turnstileToken;
    setTurnstileToken("");
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      const result = await loginCustomer(
        String(values.get("email") || "").trim(),
        String(values.get("password") || ""),
        token
      );
      // Admin sign-in from the customer login form: the backend returns an admin session only for the correct admin credentials.
      if (result?.role === "admin" && result.token) {
        sessionStorage.setItem("desiDawatAdminToken", result.token);
        navigate("/admin", { replace: true });
        return;
      }
      signIn(result);
    } catch (requestError) {
      setError((language === "fi" ? ({"Email or password is incorrect.": "Sähköpostiosoite tai salasana on väärä.", "Too many sign-in attempts. Please try again later.": "Liian monta kirjautumisyritystä. Yritä myöhemmin uudelleen.", "Please complete the security check and try again.": "Suorita turvatarkistus ja yritä uudelleen.", "Security check failed. Please complete it again.": "Turvatarkistus epäonnistui. Suorita se uudelleen.", "Could not verify the security check. Please try again.": "Turvatarkistusta ei voitu vahvistaa. Yritä uudelleen."})[requestError.message] : requestError.message) || t("Kirjautuminen epäonnistui. Yritä uudelleen.", "We could not sign you in. Please try again."));
    } finally {
      setIsSubmitting(false);
      setTurnstileResetKey((current) => current + 1);
    }
  }

  if (isChecking) {
    return (
      <section className="order-entry-page" aria-live="polite">
        <p className="eyebrow">{ui(t("Asiakastili", "Customer account"))}</p>
        <h1>{ui(t("Tarkistetaan asiakastiliä", "Checking your account"))}</h1>
      </section>
    );
  }

  if (customer) return <Navigate to="/order-now/offers" replace />;

  return (
    <section className="order-entry-page order-entry-signup customer-access-card" aria-labelledby="customer-access-title">
      <p className="eyebrow">{ui(t("Asiakastili", "Customer account"))}</p>
      <h1 id="customer-access-title">{ui(t("Kirjaudu sisään", "Log in"))}</h1>
      <p>{ui(t("Kirjaudu sisään sähköpostiosoitteella ja salasanalla, joilla loit tilisi.", "Sign in with the email address and password you used to create your account."))}</p>
      <form className="customer-auth-form" onSubmit={handleSubmit}>
        <label>
          {ui(t("Sähköpostiosoite", "Email address"))}
          <input name="email" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={254} required />
        </label>
        <label>
          {ui(t("Salasana", "Password"))}
          <input name="password" type="password" autoComplete="current-password" maxLength={128} required />
        </label>
        {turnstileSiteKey ? (
          <TurnstileWidget
            key={`${language}-${turnstileResetKey}`}
            siteKey={turnstileSiteKey}
            onToken={setTurnstileToken}
          />
        ) : (
          <p className="customer-signup-message customer-signup-error" role="alert">
            {ui(t("Kirjautumisen turvatarkistusta ei ole määritetty. Ota yhteyttä ylläpitäjään.", "Login security check is not configured. Please contact the site administrator."))}
          </p>
        )}
        {error && <p className="customer-signup-message customer-signup-error" role="alert">{ui(error)}</p>}
        <div className="order-entry-form-actions">
          <button className="button" type="submit" disabled={isSubmitting || !turnstileSiteKey || !turnstileToken}>
            {ui(isSubmitting ? t("Kirjaudutaan sisään…", "Signing in…") : t("Kirjaudu sisään", "Log in"))}
          </button>
          <Link className="button button-secondary" to="/order-now">{ui(t("Peruuta", "Cancel"))}</Link>
        </div>
      </form>
      <div className="customer-access-footer">
      <p className="customer-access-recovery"><Link to="/order-now/forgot-password">{t("Unohditko salasanasi?", "Forgot your password?")}</Link></p>
      <p className="order-entry-back">{ui(t("Uusi Desi Dawatissa?", "New to Desi Dawat?"))} <Link to="/order-now/sign-up">{ui(t("Luo asiakastili", "Create an account"))}</Link></p>
      </div>
    </section>
  );
}
