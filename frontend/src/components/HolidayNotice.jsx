import React, { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useLanguage } from "../Language.jsx";
import { getHolidaySettings } from "../api.js";
import {
  DEFAULT_HOLIDAY_SETTINGS,
  getHolidayNoticeContent,
  getHolidayPopupStorageKey,
  isHolidayActiveToday,
  normalizeHolidaySettings,
} from "../utils/holidaySettings.js";

export default function HolidayNotice() {
  const { language } = useLanguage();
  const { pathname } = useLocation();
  const [settings, setSettings] = useState(DEFAULT_HOLIDAY_SETTINGS);
  const [popupOpen, setPopupOpen] = useState(false);

  const isExcludedRoute = pathname.startsWith("/admin") || pathname === "/order-form" || pathname === "/menu-card";

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const data = await getHolidaySettings();
        if (!cancelled) {
          setSettings(normalizeHolidaySettings(data?.holiday || data));
        }
      } catch {
        // Silent fallback so storefront never breaks if holiday endpoint is unavailable.
      }
    }

    load();

    function handleHolidayUpdate(event) {
      if (event?.detail) {
        setSettings(normalizeHolidaySettings(event.detail));
      } else {
        load();
      }
    }

    window.addEventListener("desidawat-holiday-updated", handleHolidayUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener("desidawat-holiday-updated", handleHolidayUpdate);
    };
  }, []);

  const active = !isExcludedRoute && isHolidayActiveToday(settings);
  const storageKey = active ? getHolidayPopupStorageKey(settings) : "";

  useEffect(() => {
    if (!active || !storageKey) {
      setPopupOpen(false);
      return;
    }
    try {
      const seen = sessionStorage.getItem(storageKey);
      setPopupOpen(!seen);
    } catch {
      setPopupOpen(true);
    }
  }, [active, storageKey]);

  function dismissPopup() {
    setPopupOpen(false);
    if (!storageKey) return;
    try {
      sessionStorage.setItem(storageKey, "1");
    } catch {
      // Ignore storage failures in restricted browsers.
    }
  }

  if (!active) return null;

  const lang = language === "fi" ? "fi" : "en";
  const notice = getHolidayNoticeContent(settings, lang);

  return (
    <>
      <div className="dd-holiday-banner" role="status" aria-live="polite" aria-label={notice.heading}>
        <div className="dd-holiday-banner-inner">
          <span className="dd-holiday-closed-pill">{notice.closedLabel}</span>
          <span className="dd-holiday-cue">{notice.cue}</span>
          <span className="dd-holiday-dates">
            {notice.dateRange} · {notice.reopenLabel} {notice.reopenDate}
          </span>
        </div>
      </div>

      {popupOpen && (
        <div className="dd-holiday-popup-backdrop" role="presentation">
          <div
            className="dd-holiday-popup"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dd-holiday-popup-heading"
          >
            <div className="dd-holiday-popup-header" id="dd-holiday-popup-heading">
              {notice.heading}
            </div>
            <div className="dd-holiday-popup-body">
              {notice.greeting && (
                <p className="dd-holiday-popup-greeting">{notice.greeting}</p>
              )}
              <div className="dd-holiday-popup-status">
                <div className="dd-holiday-popup-row">
                  <span className="dd-holiday-closed-pill">{notice.closedTitle}</span>
                </div>
                <div className="dd-holiday-popup-dates">{notice.dateRange}</div>
              </div>
              {notice.reopenSentence && (
                <p className="dd-holiday-popup-reopen">{notice.reopenSentence}</p>
              )}
              <button type="button" className="dd-holiday-popup-ok" onClick={dismissPopup}>
                {notice.closeLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
