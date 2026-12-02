import React, { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { loginCustomer, registerCustomer } from "../api.js";
import { useCustomerAccount } from "../CustomerAccount.jsx";
import TurnstileWidget from "../components/TurnstileWidget.jsx";

export default function OrderNowPage({ mode = "choose" }) {
  const { customer, isChecking } = useCustomerAccount();

  if (mode === "login" || mode === "sign-up") {
    return mode === "sign-up" ? <CustomerSignUp /> : <CustomerLogin />;
  }

  if (customer) return <Navigate to="/" replace />;
  if (isChecking) return <p className="notice" role="status">Checking your account…</p>;

  return (
    <section className="order-entry-page order-entry-member-page" aria-labelledby="order-now-title">
      <p className="eyebrow"><span className="order-entry-member-sparkle" aria-hidden="true">✦</span> DESI DAWAT · OULU · MEMBER ACCESS</p>
      <h1 id="order-now-title">Tervetuloa Desi Dawatiin <span className="order-entry-title-en">Welcome to Desi Dawat</span></h1>
      <p className="order-entry-member-intro">Kirjaudu asiakastilillesi tai rekisteröidy nauttiaksesi ravintolan tarjouksista ja jäseneduista.<span>Sign in or create an account to enjoy restaurant offers and member benefits.</span></p>

      <article className="order-entry-member-card">
        <div className="order-entry-member-card-top">
          <div className="order-entry-member-emblem" aria-hidden="true">
            <svg viewBox="0 0 64 64" focusable="false"><circle cx="32" cy="32" r="29"/><circle cx="32" cy="24" r="9"/><path d="M15 51c2.5-9 8.2-13 17-13s14.5 4 17 13"/><path d="m48 12 2.4 4.8 5.3.8-3.9 3.8.9 5.3-4.7-2.5-4.7 2.5.9-5.3-3.9-3.8 5.3-.8L48 12Z"/></svg>
          </div>
          <div className="order-entry-member-card-title">
            <span className="order-entry-member-kicker">YOUR DESI DAWAT ACCOUNT</span>
            <h2>Registered User <span>Rekisteröitynyt asiakas</span></h2>
            <p>Already have an account? Sign in to see your offers and manage your orders.<span>Onko sinulla jo tili? Kirjaudu sisään nähdäksesi tarjouksesi ja hallitaksesi tilauksiasi.</span></p>
          </div>
        </div>

        <div className="order-entry-member-benefits" aria-label="Account benefits">
          <div><span aria-hidden="true">✦</span><p><strong>Restaurant offers</strong><small>Ravintolan tarjoukset</small></p></div>
          <div><span aria-hidden="true">♡</span><p><strong>Member rewards</strong><small>Jäsenedut ja palkinnot</small></p></div>
          <div><span aria-hidden="true">✓</span><p><strong>Easy reordering</strong><small>Sujuvampi tilaaminen</small></p></div>
        </div>

        <div className="order-entry-member-actions">
          <Link className="button" to="/order-now/login">Kirjaudu sisään <span>Log in to your account</span><b aria-hidden="true">→</b></Link>
          <div className="order-entry-member-register">
            <p><strong>Uusi asiakas?</strong> Rekisteröidy saadaksesi ravintolan tarjouksia ja jäsenetuja.<span><strong>New to Desi Dawat?</strong> Register to receive restaurant offers and benefits.</span></p>
            <Link className="button button-secondary" to="/order-now/sign-up">Luo asiakastili <span>Create account</span></Link>
          </div>
        </div>
      </article>
    </section>
  );
}

function CustomerSignUp() {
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
        <p className="eyebrow">Customer account</p>
        <h1 id="customer-access-title">Your account is ready</h1>
        <p>Welcome, {createdCustomer.customer_name}. Your account has been created successfully.</p>
        <p className="order-entry-note">You can now log in with your email and password.</p>
        <div className="order-entry-form-actions">
          <Link className="button" to="/order-now/login">Log in</Link>
          <Link className="button" to="/">Explore the menu</Link>
          <Link className="button button-secondary" to="/order-now">Back to order options</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="order-entry-page order-entry-signup" aria-labelledby="customer-access-title">
      <p className="eyebrow">Customer account</p>
      <h1 id="customer-access-title">Create your account</h1>
      <p>Join Desi Dawat to enjoy registered-customer benefits and a smoother checkout.</p>

      <form className="customer-signup-form" onSubmit={handleSubmit}>
        <label>
          Full name
          <input name="customer_name" type="text" autoComplete="name" minLength={2} maxLength={120} required />
        </label>
        <label>
          Phone number
          <input name="customer_phone" type="tel" autoComplete="tel" minLength={7} maxLength={30} required />
        </label>
        <label>
          Email address
          <input name="email" type="email" autoComplete="email" maxLength={254} required />
        </label>
        <label>
          Delivery address <span className="customer-signup-optional">(optional)</span>
          <textarea name="delivery_address" autoComplete="street-address" maxLength={500} rows={3} />
          <small className="customer-signup-optional">If you add one, we’ll save it to your account and use it to prefill future delivery orders. You can change it anytime.</small>
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
          <small>Use at least 8 characters.</small>
        </label>
        <label>
          Confirm password
          <input name="password_confirmation" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
        </label>

        {error && <p className="customer-signup-message customer-signup-error" role="alert">{error}</p>}

        <div className="order-entry-form-actions">
          <button className="button" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Creating account…" : "Create account"}
          </button>
          <Link className="button button-secondary" to="/order-now">Cancel</Link>
        </div>
      </form>

      <p className="order-entry-back"><Link to="/order-now">Back to account options</Link></p>
    </section>
  );
}

function CustomerLogin() {
  const { customer, isChecking, signIn } = useCustomerAccount();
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
      signIn(result);
    } catch (requestError) {
      setError(requestError.message || "We could not sign you in. Please try again.");
    } finally {
      setIsSubmitting(false);
      setTurnstileResetKey((current) => current + 1);
    }
  }

  if (isChecking) {
    return (
      <section className="order-entry-page" aria-live="polite">
        <p className="eyebrow">Customer account</p>
        <h1>Checking your account</h1>
      </section>
    );
  }

  if (customer) return <Navigate to="/order-now/offers" replace />;

  return (
    <section className="order-entry-page order-entry-signup" aria-labelledby="customer-access-title">
      <p className="eyebrow">Customer account</p>
      <h1 id="customer-access-title">Log in</h1>
      <p>Sign in with the email address and password you used to create your account.</p>
      <form className="customer-auth-form" onSubmit={handleSubmit}>
        <label>
          Email address
          <input name="email" type="email" autoComplete="username" maxLength={254} required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" maxLength={128} required />
        </label>
        {turnstileSiteKey ? (
          <TurnstileWidget
            key={turnstileResetKey}
            siteKey={turnstileSiteKey}
            onToken={setTurnstileToken}
          />
        ) : (
          <p className="customer-signup-message customer-signup-error" role="alert">
            Login security check is not configured. Please contact the site administrator.
          </p>
        )}
        {error && <p className="customer-signup-message customer-signup-error" role="alert">{error}</p>}
        <div className="order-entry-form-actions">
          <button className="button" type="submit" disabled={isSubmitting || !turnstileSiteKey || !turnstileToken}>
            {isSubmitting ? "Signing in…" : "Log in"}
          </button>
          <Link className="button button-secondary" to="/order-now">Cancel</Link>
        </div>
      </form>
      <p className="order-entry-back">New to Desi Dawat? <Link to="/order-now/sign-up">Create an account</Link></p>
    </section>
  );
}
