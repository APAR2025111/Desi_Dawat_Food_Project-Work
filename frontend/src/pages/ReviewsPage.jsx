import React, { useEffect, useState } from "react";
import { useLanguage } from "../Language.jsx";
import { getReviews } from "../api.js";

const MAPS_URL = "https://maps.app.goo.gl/m9tC7X394josP3Rr8";
let cachedReviews = null;

function GoogleG({ size = 20 }) {
  return (
    <svg className="reviews-google-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.77H1.4v3.09A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.39 14.32a7.22 7.22 0 0 1 0-4.64V6.59H1.4a12 12 0 0 0 0 10.82l3.99-3.09Z" />
      <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.4 6.59l3.99 3.09A7.15 7.15 0 0 1 12 4.75Z" />
    </svg>
  );
}

function Stars({ rating = 5, label }) {
  const n = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));
  return (
    <span className="reviews-stars" aria-label={label || `${n} / 5`}>
      {[0, 1, 2, 3, 4].map((i) => <span key={i} className={i < n ? "reviews-star filled" : "reviews-star"} aria-hidden="true">★</span>)}
    </span>
  );
}

function useReviewsData() {
  const [data, setData] = useState(cachedReviews);
  useEffect(() => {
    if (cachedReviews) return undefined;
    let active = true;
    getReviews()
      .then((res) => { cachedReviews = res; if (active) setData(res); })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  return data;
}

export function HeaderReviewsBadge({ onOpen }) {
  const { t } = useLanguage();
  const data = useReviewsData();
  const hasRating = data?.overallRating != null && !Number.isNaN(Number(data.overallRating));
  const score = hasRating ? Number(data.overallRating).toFixed(1) : "5.0";
  const total = Number(data?.totalRatings || 14);
  if (!total) return null;
  return (
    <button
      type="button"
      className="header-reviews-badge"
      onClick={onOpen}
      aria-label={t(`Google-arvosana ${score} / 5 (${total} arvostelua)`, `Google rating ${score} out of 5 (${total} reviews)`)}
    >
      <GoogleG size={15} />
      <span className="header-reviews-score">{score}</span>
      <span className="header-reviews-stars" aria-hidden="true">★★★★★</span>
      <span className="header-reviews-count">({total})</span>
    </button>
  );
}

function ReviewsCard({ onClose }) {
  const { t } = useLanguage();
  const data = useReviewsData();

  const url = data?.googleMapsUrl || MAPS_URL;
  const hasRating = data?.overallRating != null && !Number.isNaN(Number(data.overallRating));
  const score = hasRating ? Number(data.overallRating).toFixed(1) : null;
  const total = Number(data?.totalRatings || 0);
  const countLabel = total === 1 ? t("1 arvostelu Googlessa", "1 Google review") : t(`${total} arvostelua Googlessa`, `${total} Google reviews`);

  return (
    <div className="reviews-compact-card reviews-modal-card">
      {onClose && (
        <button type="button" className="reviews-modal-close" onClick={onClose} aria-label={t("Sulje", "Close")}>×</button>
      )}
      <p className="reviews-eyebrow">{t("Google-arvostelut · Desi Dawat Oulu", "Google Reviews · Desi Dawat Oulu")}</p>
      <h2 id="reviews-page-heading" className="reviews-compact-heading">{t("Mitä asiakkaat sanovat", "What customers say")}</h2>
      {(score || total > 0) && (
        <div className="reviews-badge-wrap">
          <a href={url} target="_blank" rel="noopener noreferrer" className="reviews-rating-badge reviews-rating-link">
            <GoogleG />
            {score && <strong className="reviews-rating-score">{score}</strong>}
            <Stars rating={hasRating ? Number(data.overallRating) : 5} label={score ? `${score} / 5` : "5 / 5"} />
            {total > 0 && <span className="reviews-rating-count">{countLabel}</span>}
            <span className="reviews-rating-arrow" aria-hidden="true">↗</span>
          </a>
        </div>
      )}
      <div className="reviews-cta-bar">
        <a href={url} target="_blank" rel="noopener noreferrer" className="reviews-btn reviews-btn-primary">{t("Jätä Google-arvostelu", "Leave a Google review")}</a>
      </div>
    </div>
  );
}

export function ReviewsModal({ open, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="reviews-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="reviews-page-heading" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <ReviewsCard onClose={onClose} />
    </div>
  );
}

export default function ReviewsPage() {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <section className="reviews-page reviews-page-compact" aria-labelledby="reviews-page-heading">
      <div className="reviews-shell">
        <ReviewsCard />
      </div>
    </section>
  );
}