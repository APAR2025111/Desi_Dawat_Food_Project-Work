import React, { useEffect, useRef, useState } from "react";

let turnstileScriptPromise;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!turnstileScriptPromise) {
    turnstileScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async = true;
      script.defer = true;
      script.onload = () => resolve(window.turnstile);
      script.onerror = () => {
        turnstileScriptPromise = undefined;
        reject(new Error("Could not load the login security check."));
      };
      document.head.appendChild(script);
    });
  }
  return turnstileScriptPromise;
}

export default function TurnstileWidget({ siteKey, onToken }) {
  const containerRef = useRef(null);
  const widgetIdRef = useRef(null);
  const [message, setMessage] = useState("Loading security check…");

  useEffect(() => {
    let active = true;
    loadTurnstile()
      .then((turnstile) => {
        if (!active || !containerRef.current) return;
        widgetIdRef.current = turnstile.render(containerRef.current, {
          sitekey: siteKey,
          action: "customer_login",
          callback: (token) => {
            if (!active) return;
            onToken(token);
            setMessage("");
          },
          "expired-callback": () => {
            onToken("");
            setMessage("Security check expired. Please complete it again.");
          },
          "error-callback": () => {
            onToken("");
            setMessage("Security check could not load. Please refresh and try again.");
          },
        });
      })
      .catch((error) => {
        if (active) setMessage(error.message);
      });

    return () => {
      active = false;
      onToken("");
      if (widgetIdRef.current !== null && window.turnstile) {
        window.turnstile.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [onToken, siteKey]);

  return (
    <div className="turnstile-field" aria-live="polite">
      <div ref={containerRef} />
      {message && <p className="hint" role="status">{message}</p>}
    </div>
  );
}
