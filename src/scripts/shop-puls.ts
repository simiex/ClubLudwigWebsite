/**
 * Puls der Shop-Live-Ansicht (Simon, 13.12.2026; zu sehen in /intern/#live).
 *
 * Solange eine Shopseite offen und sichtbar ist, meldet sie alle 15 s an
 * /shop/puls (Cloudflare Worker, worker/index.ts), dass sie da ist – mit Seite,
 * Zahl und Wert der Stücke im Warenkorb und, beim Ankommen, woher man kam.
 * Den ungefähren Ort legt erst der Worker dazu.
 *
 * Kein Cookie, nichts im Speicher des Browsers: Die Nummer ist für jeden
 * Seitenaufruf neu und lebt nur, solange die Seite offen ist. Versteckt man die
 * Seite oder geht weg, kommt sofort ein „weg“.
 *
 * Eigene Besuche: /intern/#live kann diesen Browser abmelden (Merker
 * `LIVE_SELBST_AUS`, nur auf Simons Geräten gesetzt).
 * Mit „Do Not Track“ oder „Global Privacy Control“ im Browser meldet die Seite
 * gar nichts (so steht es in der Datenschutzerklärung, Abschnitt Shop).
 */
export const LIVE_SELBST_AUS = 'clubludwig.shop.live.selbst-aus';

type Korb = () => { stueck: number; cent: number };

const TAKT = 15_000;

function zufallsId(): string {
  const c = globalThis.crypto as Crypto & { randomUUID?: () => string };
  if (typeof c.randomUUID === 'function') return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Woher jemand kam – nur ein grober Name, nie die ganze Adresse. */
function herkunft(): string | null {
  const ua = navigator.userAgent;
  const utm = new URLSearchParams(location.search).get('utm_source');
  if (utm) return utm.trim().slice(0, 40) || null;
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook';
  if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) return 'TikTok';
  let host = '';
  try {
    host = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, '') : '';
  } catch {
    host = '';
  }
  if (!host) return null;
  const namen: [RegExp, string][] = [
    [/(^|\.)instagram\.com$/, 'Instagram'],
    [/(^|\.)(facebook\.com|fb\.me)$/, 'Facebook'],
    [/(^|\.)google\./, 'Google'],
    [/(^|\.)bing\.com$/, 'Bing'],
    [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'],
    [/(^|\.)ecosia\.org$/, 'Ecosia'],
    [/(^|\.)(t\.co|x\.com|twitter\.com)$/, 'X'],
    [/(^|\.)tiktok\.com$/, 'TikTok'],
    [/(^|\.)linktr\.ee$/, 'Linktree'],
    [/(^|\.)whatsapp\.(com|net)$/, 'WhatsApp'],
    [/(^|\.)strava\.com$/, 'Strava'],
    [/(^|\.)youtube\.com$/, 'YouTube'],
  ];
  for (const [re, name] of namen) if (re.test(host)) return name;
  return host.slice(0, 40);
}

export function pulsStarten(korb: Korb) {
  const leer = { aenderung() {}, kasse() {} };
  if (!location.pathname.startsWith('/shop')) return leer;
  if (/^(localhost|127\.|\[::1\])/.test(location.hostname)) return leer;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (nav.doNotTrack === '1' || nav.globalPrivacyControl === true) return leer;
  try {
    if (localStorage.getItem(LIVE_SELBST_AUS) === '1') return leer;
  } catch {
    /* kein Speicher – dann zählt der Besuch */
  }

  const id = zufallsId();
  let vonAussen = false;
  try {
    vonAussen = !document.referrer || new URL(document.referrer).host !== location.host;
  } catch {
    vonAussen = true;
  }
  const quelle = vonAussen ? herkunft() : null;
  let erster = true;
  let uhr = 0;

  function inhalt(extra: { weg?: boolean; kasse?: boolean } = {}) {
    const k = korb();
    const d: Record<string, unknown> = { id, seite: location.pathname.slice(0, 120), stueck: k.stueck, cent: k.cent, ...extra };
    if (erster) {
      d.neu = vonAussen;
      if (quelle) d.quelle = quelle;
      erster = false;
    }
    return JSON.stringify(d);
  }

  function senden(extra: { weg?: boolean; kasse?: boolean } = {}) {
    const body = inhalt(extra);
    // Beim Weggehen überlebt nur sendBeacon zuverlässig das Schließen der Seite.
    if ((extra.weg || extra.kasse) && navigator.sendBeacon?.('/shop/puls', body)) return;
    fetch('/shop/puls', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => undefined);
  }

  function takt() {
    clearInterval(uhr);
    uhr = window.setInterval(() => {
      if (document.visibilityState === 'visible') senden();
    }, TAKT);
  }

  if (document.visibilityState === 'visible') senden();
  takt();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      senden();
      takt();
    } else {
      senden({ weg: true });
      clearInterval(uhr);
    }
  });
  addEventListener('pagehide', () => senden({ weg: true }));
  // Zurück aus dem Verlauf (bfcache): wieder da.
  addEventListener('pageshow', (ev) => {
    if (ev.persisted) {
      senden();
      takt();
    }
  });

  return {
    /** Warenkorb geändert – gleich melden, damit es live ankommt. */
    aenderung() {
      if (document.visibilityState === 'visible') senden();
    },
    /** Gleich geht es zur Stripe-Kasse. */
    kasse() {
      senden({ kasse: true });
    },
  };
}
