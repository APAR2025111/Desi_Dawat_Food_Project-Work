import React, { useEffect, useState } from "react";
import { useLanguage } from "../Language.jsx";
import { getReviews } from "../api.js";

const MAPS_URL = "https://maps.app.goo.gl/m9tC7X394josP3Rr8";

function GoogleG() {
  return (
    <svg className="reviews-google-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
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

function formatDate(r, lang) {
  if (r.relativeDate) return r.relativeDate;
  if (!r.reviewTime) return "";
  const d = new Date(r.reviewTime);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(lang === "fi" ? "fi-FI" : "en-GB", { year: "numeric", month: "short", day: "numeric" });
}

export default function ReviewsPage() {
  const { language, t } = useLanguage();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getReviews()
      .then((res) => { if (active) { setData(res); setError(""); } })
      .catch(() => { if (active) setError(t("Arvosteluja ei voitu ladata juuri nyt.", "Reviews could not be loaded right now.")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [t]);

  const url = data?.googleMapsUrl || MAPS_URL;
  const reviews = Array.isArray(data?.reviews) ? data.reviews : [];
  const hasRating = data?.overallRating != null && !Number.isNaN(Number(data.overallRating));
  const score = hasRating ? Number(data.overallRating).toFixed(1) : null;
  const total = Number(data?.totalRatings || 0);
  const countLabel = total === 1 ? t("1 arvostelu Googlessa", "1 Google review") : t(`${total} arvostelua Googlessa`, `${total} Google reviews`);

  return (
    <section className="reviews-page" aria-labelledby="reviews-page-heading">
      <div className="reviews-shell">
        <header className="reviews-header">
          <p className="reviews-eyebrow">{t("Google-arvostelut · Desi Dawat Oulu", "Google Reviews · Desi Dawat Oulu")}</p>
          <h1 id="reviews-page-heading">{t("Mitä asiakkaat sanovat", "What customers say")}</h1>
          <p className="reviews-subtitle">{t("Tuoretta kasvisruokaa kotikeittiöstämme Pateniemestä.", "Freshly cooked vegetarian Indian comfort food from our home kitchen in Pateniemi.")}</p>
          {(score || total > 0) && (
            <div className="reviews-rating-badge">
              <GoogleG />
              {score && <strong className="reviews-rating-score">{score}</strong>}
              <Stars rating={hasRating ? Number(data.overallRating) : 5} label={score ? `${score} / 5` : "5 / 5"} />
              {total > 0 && <span className="reviews-rating-count">{countLabel}</span>}
            </div>
          )}
        </header>

        {loading && <div className="reviews-state-card" role="status"><p>{t("Ladataan asiakasarvosteluja...", "Loading customer reviews...")}</p></div>}
        {!loading && error && (
          <div className="reviews-state-card">
            <p>{error}</p>
            <p className="reviews-state-hint">{t("Voit lukea kaikki arvostelumme suoraan Google Mapsissa.", "You can read all our reviews directly on Google Maps.")}</p>
          </div>
        )}
        {!loading && !error && reviews.length === 0 && (
          <div className="reviews-state-card">
            <p>{t("Google-arvostelut synkronoidaan tänne pian. Sillä välin voit lukea kaikki arvostelumme ja jättää oman arvostelusi Google Mapsissa.", "Google reviews will appear here shortly. In the meantime, you can read all our reviews or leave your own on Google Maps.")}</p>
          </div>
        )}

        {!loading && !error && reviews.length > 0 && (
          <div className="reviews-grid">
            {reviews.map((r) => {
              const dateLabel = formatDate(r, language);
              const initial = String(r.authorName || "G").trim().charAt(0).toUpperCase() || "G";
              return (
                <article key={r.id || r.googleReviewId} className="review-card">
                  <div className="review-card-top">
                    <Stars rating={r.rating} label={`${r.rating} / 5`} />
                    <GoogleG />
                  </div>
                  <p className="review-card-text">{r.text || t("Arvostelu ilman kommenttia.", "Rated on Google.")}</p>
                  <footer className="review-card-author">
                    {r.authorPhotoUrl ? (
                      <img src={r.authorPhotoUrl} alt="" className="review-avatar review-avatar-img" width="40" height="40" loading="lazy" referrerPolicy="no-referrer" />
                    ) : (
                      <span className="review-avatar" aria-hidden="true">{initial}</span>
                    )}
                    <div className="review-author-meta">
                      <strong>{r.authorName}</strong>
                      {dateLabel && <span>{dateLabel}</span>}
                    </div>
                  </footer>
                </article>
              );
            })}
          </div>
        )}

        <div className="reviews-cta-bar">
          <a href={url} target="_blank" rel="noopener noreferrer" className="reviews-btn reviews-btn-secondary">{t("Lue kaikki Googlessa", "Read all on Google")}</a>
          <a href={url} target="_blank" rel="noopener noreferrer" className="reviews-btn reviews-btn-primary">{t("Jätä Google-arvostelu", "Leave a Google Review")}</a>
        </div>
      </div>
    </section>
  );
}
