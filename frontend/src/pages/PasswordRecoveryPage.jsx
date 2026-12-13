import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { requestPasswordReset, resetCustomerPassword } from "../api.js";
import { useLanguage } from "../Language.jsx";
import { useCustomerAccount } from "../CustomerAccount.jsx";
export default function PasswordRecoveryPage({ reset=false }) {
  const { t }=useLanguage(); const { signOut }=useCustomerAccount();
  // Keep the token on this history entry so refresh works without exposing it in the URL.
  const [token]=useState(()=>reset
    ? new URLSearchParams(window.location.hash.slice(1)).get("token") || window.history.state?.passwordResetToken || ""
    : "");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState(false);
  useEffect(()=>{
    const previous=document.querySelector('meta[name="referrer"]');
    const element=previous || document.createElement("meta");const old=element.content;
    element.name="referrer";element.content="no-referrer";if(!previous)document.head.append(element);
    if(reset && window.location.hash){
      const state={...window.history.state};
      if(/^[a-f0-9]{64}$/.test(token))state.passwordResetToken=token;
      else delete state.passwordResetToken;
      window.history.replaceState(state,"",window.location.pathname);
    }
    return ()=>{if(previous)element.content=old;else element.remove();};
  },[reset,token]);
  async function submit(event) {
    event.preventDefault();setError("");const values=new FormData(event.currentTarget);
    if(reset && values.get("password")!==values.get("confirm")){setError(t("Salasanat eivät täsmää.","Passwords do not match."));return;}
    if(reset && new TextEncoder().encode(String(values.get("password"))).length>72){setError(t("Salasana saa olla enintään 72 UTF-8-tavua.","The password must be no more than 72 UTF-8 bytes."));return;}
    setBusy(true);
    try {
      if(reset){
        await resetCustomerPassword(token,String(values.get("password")));
        const state={...window.history.state};delete state.passwordResetToken;
        window.history.replaceState(state,"",window.location.href);
        signOut();
      }else await requestPasswordReset(String(values.get("email")).trim());
      setDone(true);
    } catch {setError(reset?t("Linkki on vanhentunut tai sitä on jo käytetty, tai palvelu on tilapäisesti poissa käytöstä. Pyydä uusi linkki tai yritä myöhemmin.","The link may have expired or already been used, or the service is temporarily unavailable. Request a new link or try again later."):t("Palvelu on tilapäisesti poissa käytöstä. Yritä myöhemmin tai ota yhteyttä Desi Dawatiin.","Recovery is temporarily unavailable. Please try later or contact Desi Dawat."));}
    finally{setBusy(false);}
  }
  return <section className="order-entry-page order-entry-signup customer-access-card customer-recovery-card" aria-labelledby="password-recovery-title">
    <p className="eyebrow">DESI DAWAT · {t("Asiakastili", "Customer account")}</p>
    <h1 id="password-recovery-title">{reset?t("Vaihda salasana","Reset password"):t("Unohditko salasanasi?","Forgot your password?")}</h1>
    {!done && <p className="customer-access-intro">{reset?t("Valitse uusi salasana asiakastilillesi.","Choose a new password for your customer account."):t("Anna tilisi sähköpostiosoite, niin lähetämme sinulle vaihtolinkin.","Enter your account email and we’ll send you a reset link.")}</p>}
    {done?<p className="customer-recovery-success" role="status">{reset?t("Salasana vaihdettu. Kirjaudu uudelleen sisään.","Your password has been updated. Please log in again."):t("Jos sähköpostiosoitteella on tili, saat pian salasanan vaihtolinkin. Tarkista myös roskaposti.","If an account exists for that email, a reset link will be sent shortly. Check your spam folder too.")}</p>:reset&&!/^[a-f0-9]{64}$/.test(token)?<p role="alert">{t("Avaa sähköpostissa saamasi linkki tai pyydä uusi.","Open the link from your email or request a new one.")}</p>:<form className="customer-auth-form" onSubmit={submit}>
      {reset?<><label>{t("Uusi salasana","New password")}<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required/></label><small>{t("Vähintään 8 merkkiä, enintään 72 UTF-8-tavua.","At least 8 characters, up to 72 UTF-8 bytes.")}</small><label>{t("Vahvista salasana","Confirm password")}<input name="confirm" type="password" autoComplete="new-password" minLength={8} maxLength={72} required/></label></>:<label>{t("Sähköpostiosoite","Email address")}<input name="email" type="email" autoComplete="email" maxLength={254} required/></label>}
      {error&&<p className="form-error" role="alert">{error}</p>}
      <button className="button" disabled={busy} type="submit">{busy?t("Odota...","Please wait..."):reset?t("Tallenna uusi salasana","Save new password"):t("Lähetä vaihtolinkki","Send reset link")}</button>
    </form>}
    <p className="customer-access-footer"><Link to="/order-now/login">{t("Takaisin kirjautumiseen","Back to login")}</Link>{reset&&<> · <Link to="/order-now/forgot-password">{t("Pyydä uusi linkki","Request a new link")}</Link></>}</p>
  </section>;
}
