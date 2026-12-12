import { useLanguage } from "../Language.jsx";
import React, { useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet } from "react-router-dom";
import { useCustomerAccount } from "../CustomerAccount.jsx";
import { getCustomerSurpriseRewards, saveCustomerDateOfBirth } from "../api.js";
import { getSelectedCustomerRewardId, saveSelectedCustomerRewardId } from "../utils/customerRewardSelection.js";

export default function CustomerAccountPage() {
  const { ui } = useLanguage();
  const { language, t } = useLanguage();
  const { customer, isChecking, sessionError, signOut } = useCustomerAccount();

  if (isChecking || (!customer && sessionError)) {
    return (
      <section className="order-entry-page">
        <h1>{ui(t("Oma tili", "My Account"))}</h1>
        {sessionError ? <p role="alert">{ui(sessionError)}</p> : <p role="status">{ui("Checking your account…")}</p>}
      </section>
    );
  }
  if (!customer) return <Navigate to="/order-now/login" replace />;

  return (
    <section className="order-entry-page" aria-labelledby="customer-account-title">
      <p className="eyebrow">{ui(t("Oma tili", "My Account"))}</p>
      <h1 id="customer-account-title">{ui(t("Tervetuloa", "Welcome"))}, {customer.customer_name}</h1>
      <div className="customer-account-actions">
        <nav className="order-entry-form-actions" aria-label={t("Asiakastili", "Customer account")}>
          <Link className="button button-secondary" to="/">{ui(t("Ruokalista", "Menu"))}</Link>
          <NavLink className="button button-secondary" to="/order-now/offers">{ui(t("Tarjoukset", "Offers"))}</NavLink>
          <NavLink className="button button-secondary" to="/order-now/my-orders">{ui(t("Omat tilaukset", "My Orders"))}</NavLink>
          <NavLink className="button button-secondary" to="/order-now/rewards">{ui(t("Jäsenedut", "Member Rewards"))}</NavLink>
        </nav>
        <button className="button button-secondary" type="button" onClick={signOut}>{ui(t("Kirjaudu ulos", "Log out"))}</button>
      </div>
      <Outlet />
    </section>
  );
}

export function CustomerProfile() {
  const { ui } = useLanguage();
  const { language, t } = useLanguage();
  const { customer } = useCustomerAccount();
  const details = [
    [t("Asiakasnumero", "Customer ID"), customer.customer_id],
    [t("Nimi", "Name"), customer.customer_name],
    [t("Sähköposti", "Email"), customer.email],
    [t("Puhelin", "Phone"), customer.customer_phone],
    [t("Toimitusosoite", "Delivery address"), customer.delivery_address],
  ];

  return (
    <section className="customer-profile-details" aria-labelledby="customer-profile-title">
      <h2 id="customer-profile-title">{ui(t("Profiilin tiedot", "Profile details"))}</h2>
      <dl>
        {details.map(([label, value]) => (
          <div key={label}>
            <dt>{ui(label)}</dt>
            <dd>{ui(value || t("Ei annettu", "Not provided"))}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function CustomerOffers() {
  const { ui } = useLanguage();
  const { language, t } = useLanguage();
  const { customer, sessionError, token } = useCustomerAccount();
  const signupPercent = customer.signup_discount_percent;

  return (
    <section aria-labelledby="customer-offers-title">
      <h2 id="customer-offers-title">{ui(t("Tarjouksesi", "Your offers"))}</h2>
      <ul className="customer-order-list">
        <li>
          <h3>{ui(t("Kertaluonteinen 10 %:n rekisteröitymisetu", "One-time 10% sign-up offer"))}</h3>
          {sessionError || signupPercent === undefined ? (
            <p>{ui(t("Tarjouksen tila ei ole juuri nyt saatavilla.", "Offer status is currently unavailable."))}</p>
          ) : (
            <p>{ui(signupPercent > 0 ? t("Käytettävissä seuraavalla kirjautuneena tekemälläsi tilauksella. Koskee ruokaa.", "Available on your next signed-in order. Applies to food.") : t("Jo käytetty.", "Already used."))}</p>
          )}
        </li>
        <li>
          <h3>{ui(t("Syntymäpäiväviikon tarjous", "Birthday-week offer"))}</h3>
          <p>{ui(t("10 %:n alennus ruoasta yhdellä tilauksella syntymäpäiväviikollasi kerran vuodessa.", "10% off food on one order during your birthday week, once a year."))}</p>
          <CustomerBirthday key={customer.customer_id} />
        </li>
        <li>
          <h3>{ui(t("Yllätysetu", "Surprise reward"))}</h3>
          <p>{ui(t("Jokainen loppuun toimitettu, kirjautuneena tehty tilaus, jonka ruokien välisummaa on yli 30 €, tuo yhden yllätysedun: 1–10 %:n alennuksen tai ilmaisen lisäannoksen.", "Each completed signed-in order with a food subtotal over €30 earns one surprise reward: 1–10% off or a free add-on dish."))}</p>
          <p>{ui(t("Katso ansaitsemasi kupongit Jäsenedut-sivulta.", "Check Member Rewards for coupons you have earned."))}</p>
        </li>
      </ul>
    </section>
  );
}

export function MemberRewards() {
  const { ui } = useLanguage();
  const { language, t } = useLanguage();
  const { token, customer } = useCustomerAccount();
  const [rewards, setRewards] = useState([]);
  const [selectedRewardId, setSelectedRewardId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    getCustomerSurpriseRewards(token, controller.signal)
      .then(({ rewards: availableRewards }) => {
        const available = Array.isArray(availableRewards) ? availableRewards : [];
        setRewards(available);
        const selectableRewards = available.filter((reward) => !reward.redeemed_at && !reward.redemption_order_id);
        const birthdayAvailable = Number(customer?.birthday_discount_percent) > 0;
        const signupAvailable = Number(customer?.signup_discount_percent) > 0;
        const savedId = getSelectedCustomerRewardId(customer?.customer_id);
        const savedRewardIsAvailable = selectableRewards.some((reward) => String(reward.reward_id) === savedId);
        const nextId = savedId === "birthday" && birthdayAvailable
          ? "birthday"
          : savedId === "signup" && signupAvailable
            ? "signup"
          : savedId === "none"
            ? "none"
          : savedRewardIsAvailable
            ? savedId
            : birthdayAvailable
              ? "birthday"
              : signupAvailable
                ? "signup"
                : selectableRewards.length === 1 ? String(selectableRewards[0].reward_id) : "";
        setSelectedRewardId(nextId);
        saveSelectedCustomerRewardId(customer?.customer_id, nextId);
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) setError(requestError.message || "Surprise rewards are temporarily unavailable. Please try again later.");
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, customer?.customer_id]);

  function chooseReward(rewardId) {
    const nextId = String(rewardId);
    setSelectedRewardId(nextId);
    saveSelectedCustomerRewardId(customer?.customer_id, nextId);
  }

  return (
    <section className="member-rewards" aria-labelledby="member-rewards-title">
      <div className="member-rewards-heading">
        <p className="eyebrow">{ui(t("Pieni yllätys sinulle", "A little something for you"))}</p>
        <h2 id="member-rewards-title">{ui(t("Jäsenetukupongit", "Member reward coupons"))}</h2>
        <p>{ui(t("Ansaitsemasi yllätyskupongit ja voimassa oleva syntymäpäiväetu näkyvät täällä. Valitse yksi seuraavalle tilauksellesi.", "Your earned surprise coupons and any active birthday offer appear here. Choose one for your next order."))}</p>
      </div>
      {loading && <p role="status">{ui("Loading your coupons…")}</p>}
      {error && <p className="form-error" role="alert">{ui(error)}</p>}
      {!loading && !error && (
        <div className="member-reward-grid">
          {ui((() => {
            const signupUsed = Number(customer?.signup_discount_percent) <= 0;
            const usedDate = customer?.signup_offer_used_at ? new Date(customer.signup_offer_used_at) : null;
            const usedDateLabel = usedDate && !Number.isNaN(usedDate.getTime())
              ? usedDate.toLocaleDateString((language === "fi" ? "fi-FI" : "en-GB"), { timeZone: "Europe/Helsinki" })
              : "";
            return (
              <article className={`member-reward-card${signupUsed ? " member-reward-used-card" : ""}`} key="signup-offer">
                <div className="member-reward-card-top">
                  <span className="member-reward-sparkle" aria-hidden="true">✦</span>
                  <span className="member-reward-tag">{ui(t("REKISTERÖITYMISETU", "SIGN-UP OFFER"))}</span>
                  <span className="member-reward-reference">{ui(t("Kertaluonteinen", "One-time"))}</span>
                </div>
                <div className="member-reward-main">
                  <p className="member-reward-kicker">{ui(t("Tervetuloetu", "Welcome offer"))}</p>
                  <h3>{ui(t("10 % ALENNUS", "10% OFF"))}</h3>
                  <p className="member-reward-description">{ui(signupUsed ? t("Kertaluonteinen rekisteröitymisetusi on käytetty.", "Your one-time sign-up discount has been used.") : t("Kertaluonteinen ruoka-alennus seuraavalle tilauksellesi.", "A one-time discount on food for your next order."))}</p>
                </div>
                <div className="member-reward-card-bottom">
                  <p>{ui(signupUsed ? `${t("Käytetty", "Used")}${usedDateLabel ? ` · ${usedDateLabel}` : ""}` : t("Käytettävissä seuraavaan tilaukseesi", "Available for your next order"))}</p>
                  {!signupUsed && (
                    <button
                      className={`member-reward-select${selectedRewardId === "signup" ? " selected" : ""}`}
                      type="button"
                      aria-pressed={selectedRewardId === "signup"}
                      onClick={() => chooseReward("signup")}
                    >
                      {ui(selectedRewardId === "signup" ? t("Valittu seuraavaan tilaukseen", "Selected for next order") : t("Käytä rekisteröitymisetu", "Use sign-up offer"))}
                    </button>
                  )}
                </div>
              </article>
            );
          })())}
          {Number(customer?.birthday_discount_percent) > 0 && (
            <article className="member-reward-card member-reward-birthday-card" key="birthday-offer">
              <div className="member-reward-card-top">
                <span className="member-reward-sparkle" aria-hidden="true">✦</span>
                <span className="member-reward-tag">{ui(t("SYNTYMÄPÄIVÄETU", "BIRTHDAY OFFER"))}</span>
                <span className="member-reward-reference">{ui(t("Kerran vuodessa", "Once a year"))}</span>
              </div>
              <div className="member-reward-main">
                <p className="member-reward-kicker">{ui(t("Syntymäpäiväviikkosi", "Your birthday week"))}</p>
                <h3>{ui(Number(customer.birthday_discount_percent))}% {ui(t("ALENNUS", "OFF"))}</h3>
                <p className="member-reward-description">{ui(t("Syntymäpäiväetu yhdelle ruokatilaukselle, voimassa tällä viikolla.", "A birthday treat for one food order, available this week."))}</p>
              </div>
              <div className="member-reward-card-bottom">
                <p>{ui(t("Käytetään automaattisesti kassalla, ellet valitse yllätyskuponkia.", "Automatically used at checkout unless you choose a surprise coupon."))}</p>
                <button
                  className={`member-reward-select${selectedRewardId === "birthday" ? " selected" : ""}`}
                  type="button"
                  aria-pressed={selectedRewardId === "birthday"}
                  onClick={() => chooseReward("birthday")}
                >
                  {ui(selectedRewardId === "birthday" ? t("Valittu seuraavaan tilaukseen", "Selected for next order") : t("Käytä syntymäpäiväetu", "Use birthday offer"))}
                </button>
              </div>
            </article>
          )}
          {rewards.map((reward) => {
            const rewardUsed = Boolean(reward.redeemed_at || reward.redemption_order_id);
            const expiry = new Date(reward.expires_at);
            const orderDate = new Date(reward.qualifying_order_date);
            const orderDateLabel = Number.isNaN(orderDate.getTime())
              ? ""
              : orderDate.toLocaleDateString((language === "fi" ? "fi-FI" : "en-GB"), { timeZone: "Europe/Helsinki" });
            const redemptionDate = reward.redemption_order_date || reward.redeemed_at;
            const redemptionDateValue = redemptionDate ? new Date(redemptionDate) : null;
            const redemptionDateLabel = redemptionDateValue && !Number.isNaN(redemptionDateValue.getTime())
              ? redemptionDateValue.toLocaleDateString((language === "fi" ? "fi-FI" : "en-GB"), { timeZone: "Europe/Helsinki" })
              : "";
            const rewardLabel = reward.reward_type === "percent"
              ? `${Number(reward.reward_value)}% ${t("ALENNUS", "OFF")}`
              : t("ILMAINEN LISÄANNOS", "FREE ADD-ON");
            return (
              <article className={`member-reward-card${rewardUsed ? " member-reward-used-card" : ""}`} key={reward.reward_id}>
                <div className="member-reward-card-top">
                  <span className="member-reward-sparkle" aria-hidden="true">✦</span>
                  <span className="member-reward-tag">{ui(t("YLLÄTYSETU", "SURPRISE REWARD"))}</span>
                  <span className="member-reward-reference">{ui(t("Kuponki", "Coupon"))} #{ui(String(reward.reward_id).padStart(4, "0"))}</span>
                </div>
                <div className="member-reward-main">
                  <p className="member-reward-kicker">
                    {ui(reward.qualifying_order_receipt_number ? `${t("Myönnetty kuitista", "Issued for receipt")} #${reward.qualifying_order_receipt_number}` : t("Yllätys Desi Dawatilta", "A treat from Desi Dawat"))}
                    {ui(orderDateLabel && ` · ${orderDateLabel}`)}
                  </p>
                  <h3>{ui(rewardLabel)}</h3>
                  <p className="member-reward-description">
                    {ui(reward.reward_type === "percent"
                      ? t("Alennus koskee ruokaa kassalla.", "Your discount applies to food at checkout.")
                      : t(`Saat tilauksesi mukana: ${reward.addon_item_name || "ilmainen lisäannos"}.`, `Enjoy ${reward.addon_item_name || "a free add-on dish"} with your order.`))}
                  </p>
                  {rewardUsed && <span className="member-reward-used-badge">{ui(t("KÄYTETTY", "USED"))}</span>}
                </div>
                <div className="member-reward-card-bottom">
                  {rewardUsed ? (
                    <p>
                      {ui(t("Käytetty", "Used"))}{ui(redemptionDateLabel ? ` · ${redemptionDateLabel}` : "")}
                      {ui(reward.redemption_receipt_number
                        ? ` · ${t("Kuitti", "Receipt")} #${reward.redemption_receipt_number}`
                        : reward.redemption_order_id ? ` · ${t("Tilaus", "Order")} #${reward.redemption_order_id}` : "")}
                    </p>
                  ) : (
                    <>
                      <p>{ui(t("Käytä seuraavaan tilaukseen viimeistään", "Apply to your next order by"))} <time dateTime={expiry.toISOString()}>{ui(expiry.toLocaleDateString((language === "fi" ? "fi-FI" : "en-GB")))}</time></p>
                      <button
                        className={`member-reward-select${selectedRewardId === String(reward.reward_id) ? " selected" : ""}`}
                        type="button"
                        aria-pressed={selectedRewardId === String(reward.reward_id)}
                        onClick={() => chooseReward(selectedRewardId === String(reward.reward_id) ? "none" : reward.reward_id)}
                      >
                        {ui(selectedRewardId === String(reward.reward_id) ? t("Valittu seuraavaan tilaukseen", "Selected for next order") : t("Käytä seuraavassa tilauksessa", "Use on next order"))}
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CustomerBirthday() {
  const { ui } = useLanguage();
  const { language, t } = useLanguage();
  const { token, customer } = useCustomerAccount();
  const [savedBirthday, setSavedBirthday] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const birthday = savedBirthday ?? customer;

  async function saveBirthday(event) {
    event.preventDefault();
    const dateOfBirth = new FormData(event.currentTarget).get("date_of_birth");
    setIsSaving(true);
    setError("");
    try {
      setSavedBirthday(await saveCustomerDateOfBirth(token, dateOfBirth));
    } catch (requestError) {
      setError(requestError.message || "Could not save your date of birth. Please try again.");
    } finally {
      setIsSaving(false);
    }
  }

  if (birthday.date_of_birth) {
    const formattedDate = new Date(birthday.date_of_birth).toLocaleDateString((language === "fi" ? "fi-FI" : "en-GB"), {
      dateStyle: "long", timeZone: "UTC",
    });
    return (
      <div>
        <p>{ui(t("Syntymäaika tallennettu", "Date of birth saved"))} · <time dateTime={birthday.date_of_birth}>{ui(formattedDate)}</time></p>
        {birthday.birthday_discount_percent > 0 && (
          <p>{ui(t("Syntymäpäiväetusi on saatavilla Jäsenedut-sivulla ja käytetään, ellet valitse muuta tarjousta.", "Your birthday offer is available in Member Rewards and will be used unless you choose another offer."))}</p>
        )}
      </div>
    );
  }
  if (birthday.date_of_birth === undefined) return null;

  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Helsinki" });
  return (
    <form className="customer-auth-form" onSubmit={saveBirthday}>
      <label>
        {ui(t("Syntymäaika", "Date of birth"))}
        <input type="date" name="date_of_birth" autoComplete="bday" min="1000-01-01" max={today}
          aria-describedby="birthday-date-warning" required disabled={isSaving} />
      </label>
      <p id="birthday-date-warning">{ui(t("Syötä syntymäaikasi huolellisesti. Sitä ei voi muuttaa tallentamisen jälkeen.", "Please enter your date of birth carefully. It cannot be changed once saved."))}</p>
      {error && <p role="alert">{ui(error)}</p>}
      <div className="order-entry-form-actions">
        <button className="button button-secondary" type="submit" disabled={isSaving}>
          {ui(isSaving ? "Saving…" : t("Tallenna syntymäaika", "Save date of birth"))}
        </button>
      </div>
    </form>
  );
}
