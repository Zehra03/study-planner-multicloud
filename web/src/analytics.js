// Google Analytics 4 (gtag.js). The measurement id is public by design and is
// injected at build time (VITE_GA_ID). Events never carry names, e-mails or
// file names, only coarse, non-personal parameters.
const GA_ID = import.meta.env.VITE_GA_ID;

export function initAnalytics() {
  if (!GA_ID || window.gtag) return;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // gtag.js expects the arguments object itself, not an array copy.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  window.gtag('config', GA_ID);

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
  document.head.appendChild(script);
}

/** Sends a GA4 event; a no-op when analytics is not configured. */
export function track(eventName, params = {}) {
  window.gtag?.('event', eventName, params);
}
