import { translateUiText } from "./utils/uiTranslation.js";
import React, { createContext, useContext, useEffect, useState } from "react";
const LanguageContext = createContext(null);
export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(() => {
    try { return localStorage.getItem("desidawat-language") === "en" ? "en" : "fi"; }
    catch { return "fi"; }
  });
  useEffect(() => {
    document.documentElement.lang = language;
    try { localStorage.setItem("desidawat-language", language); } catch { /* Storage may be disabled. */ }
  }, [language]);
  const t = (fi, en) => language === "fi" ? fi : en;
  return <LanguageContext.Provider value={{ language, setLanguage, t, ui: value => translateUiText(value, language) }}>{children}</LanguageContext.Provider>;
}
export function useLanguage() { return useContext(LanguageContext); }
