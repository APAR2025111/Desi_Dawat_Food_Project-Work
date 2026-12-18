import React from "react";
import { LETTERHEAD } from "../letterhead.js";

export default function Letterhead({ className = "desi-letterhead", logoSrc = LETTERHEAD.logo }) {
  return (
    <header className={className}>
      <section className="desi-letterhead-hours">
        <h2>Aukioloajat / Opening hours</h2>
        {LETTERHEAD.openingHours.map(({ days, hours }) => (
          <p key={days}><strong>{days}:</strong> {hours}</p>
        ))}
      </section>
      <div className="desi-letterhead-brand">
        <img src={logoSrc} alt="Desi Dawat logo" width="1254" height="1254" decoding="async" />
        <div className="desi-letterhead-details">
          <h1>{LETTERHEAD.name}</h1>
          <p>{LETTERHEAD.finnish}</p>
          <p>{LETTERHEAD.english}</p>
          <p>{LETTERHEAD.address} · Puh. / Tel. {LETTERHEAD.phone}</p>
          <p>Email: {LETTERHEAD.email}</p>
        </div>
      </div>
    </header>
  );
}
