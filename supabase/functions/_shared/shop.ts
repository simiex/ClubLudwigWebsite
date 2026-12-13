/**
 * ============================================================================
 * Shop: Stripe, Katalog, Mails (Simon, 13.12.2026)
 * ============================================================================
 * Gemeinsam für die Function `shop` (Wege kasse, stripe, widerruf, intern).
 *
 * Secrets (Supabase → Edge Functions → Secrets):
 *   STRIPE_SECRET_KEY      sk_live_… / sk_test_… (oder ein eingeschränkter Schlüssel rk_…)
 *   STRIPE_WEBHOOK_SECRET  whsec_… des Webhook-Endpunkts …/functions/v1/shop/stripe
 *   RESEND_API_KEY         schon da (Newsletter)
 *
 * Der Katalog kommt von der Website (/shop/katalog.json, gebaut aus
 * src/data/shop.json). Die Preisrechnung steht auch in src/lib/shop-rechnen.ts –
 * beide gleich halten.
 * ============================================================================
 */
import { MAIL_REPLY_TO, SERVICE_ROLE_KEY, SITE_URL, SUPABASE_URL } from './config.ts';

/** Angaben des Anbieters – wie src/config/site.ts (`legal`, `contact`). Beide gleich halten. */
export const ANBIETER = {
  name: 'Simon Lanzrath',
  strasse: 'Sankt Augustiner Str. 11',
  ort: '53225 Bonn',
  email: 'simon@clubludwig.app',
  ustId: 'DE435108927',
};

/** Fest, damit die Antworten von Stripe immer gleich aussehen. */
const STRIPE_VERSION = '2024-06-20';

export const STRIPE_KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
export const STRIPE_WEBHOOK_SECRET = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';
/** Daran erkennt der Webhook Kassen aus diesem Shop (falls Stripe noch für anderes genutzt wird). */
export const QUELLE = 'clubludwig-shop';

/* -------------------------------------------------------------------------- */
/* Antworten                                                                   */
/* -------------------------------------------------------------------------- */

const ERLAUBT = [/^https:\/\/(www\.)?clubludwig\.app$/, /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/, /^http:\/\/localhost:\d+$/];

export function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ERLAUBT.some((r) => r.test(origin)) ? origin : 'https://clubludwig.app',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    Vary: 'Origin',
  };
}

export function json(req: Request, daten: unknown, status = 200): Response {
  return new Response(JSON.stringify(daten), {
    status,
    headers: { ...cors(req), 'Content-Type': 'application/json; charset=utf-8' },
  });
}

/* -------------------------------------------------------------------------- */
/* Stripe (REST, ohne SDK)                                                     */
/* -------------------------------------------------------------------------- */

/** Verschachtelte Werte in Stripes Formularschreibweise: a[b][0][c]=… */
function formular(obj: unknown, prefix = '', out = new URLSearchParams()): URLSearchParams {
  if (obj === undefined || obj === null) return out;
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => formular(v, `${prefix}[${i}]`, out));
  } else if (typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      formular(v, prefix ? `${prefix}[${k}]` : k, out);
    }
  } else {
    out.append(prefix, String(obj));
  }
  return out;
}

export async function stripe<T = Record<string, unknown>>(
  methode: 'GET' | 'POST',
  pfad: string,
  daten?: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(`https://api.stripe.com/v1/${pfad}`, {
    method: methode,
    headers: {
      Authorization: `Bearer ${STRIPE_KEY}`,
      'Stripe-Version': STRIPE_VERSION,
      ...(methode === 'POST' ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: methode === 'POST' ? formular(daten ?? {}).toString() : undefined,
  });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(`Stripe ${res.status}: ${body?.error?.message ?? JSON.stringify(body)}`);
  }
  return body as T;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Prüft die Signatur eines Stripe-Webhooks (Stripe-Signature: t=…,v1=…). */
export async function signaturPruefen(roh: string, kopf: string | null, secret: string): Promise<boolean> {
  if (!kopf || !secret) return false;
  const teile = kopf.split(',').map((t) => t.split('=') as [string, string]);
  const t = teile.find(([k]) => k === 't')?.[1];
  const v1 = teile.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || v1.length === 0) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const soll = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${roh}`)));
  return v1.some((v) => gleichLang(v, soll));
}

function gleichLang(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/* -------------------------------------------------------------------------- */
/* Datenbank (Service-Role)                                                    */
/* -------------------------------------------------------------------------- */

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>, token = SERVICE_ROLE_KEY): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: token === SERVICE_ROLE_KEY ? SERVICE_ROLE_KEY : (Deno.env.get('SUPABASE_ANON_KEY') ?? ''),
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${fn} ${res.status}: ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}

/* -------------------------------------------------------------------------- */
/* Katalog                                                                     */
/* -------------------------------------------------------------------------- */

export type Option = { name: string; werte: string[] };
export type Produkt = {
  id: string;
  name: string;
  preis: number;
  aufpreis?: Record<string, number>;
  bilder: string[];
  bilder_je?: Record<string, string[]>;
  optionen?: Option[];
  ausverkauft?: string[];
  aktiv?: boolean;
  tapstitch?: string;
};
export type Katalog = {
  steuer: string;
  lieferzeit: string;
  versand: { name: string; preis: number; frei_ab: number | null; tage_min: number; tage_max: number; laender: string[] };
  telefon: boolean;
  agb_haken: boolean;
  produkte: Produkt[];
};

let katalogCache: { zeit: number; k: Katalog } | null = null;

export async function katalogLaden(): Promise<Katalog> {
  if (katalogCache && Date.now() - katalogCache.zeit < 60_000) return katalogCache.k;
  const res = await fetch(`${SITE_URL}/shop/katalog.json`, { headers: { 'Cache-Control': 'no-cache' } });
  if (!res.ok) throw new Error(`Katalog ${res.status}`);
  const k = (await res.json()) as Katalog;
  katalogCache = { zeit: Date.now(), k };
  return k;
}

export type Wahl = Record<string, string>;

export const varianteText = (p: Produkt, wahl: Wahl) =>
  (p.optionen ?? []).map((o) => wahl[o.name]).filter(Boolean).join(' / ');

/**
 * Nimmt aus der Wahl nur die Optionen des Produkts (eine alte, inzwischen
 * gestrichene Option im Warenkorb stört nicht). null, wenn etwas fehlt oder
 * ein Wert unbekannt ist.
 */
export function wahlBereinigen(p: Produkt, wahl: unknown): Wahl | null {
  const roh = (wahl && typeof wahl === 'object' ? wahl : {}) as Record<string, unknown>;
  const sauber: Wahl = {};
  for (const o of p.optionen ?? []) {
    const w = roh[o.name];
    if (typeof w !== 'string' || !o.werte.includes(w)) return null;
    sauber[o.name] = w;
  }
  return sauber;
}

export function istAusverkauft(p: Produkt, wahl: Wahl): boolean {
  const aus = p.ausverkauft ?? [];
  const werte = (p.optionen ?? []).map((o) => wahl[o.name]);
  return aus.includes(werte.join(' / ')) || werte.some((w) => aus.includes(w));
}

export const preisFuer = (p: Produkt, wahl: Wahl) =>
  Object.values(wahl).reduce((s, w) => s + (p.aufpreis?.[w] ?? 0), p.preis);

export function bildFuer(p: Produkt, wahl: Wahl): string | undefined {
  for (const w of Object.values(wahl)) {
    const b = p.bilder_je?.[w];
    if (b?.length) return b[0];
  }
  return p.bilder[0];
}

/* -------------------------------------------------------------------------- */
/* Mails                                                                       */
/* -------------------------------------------------------------------------- */

export const euro = (cent: number) =>
  (cent / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const PAPIER = '#EEE7D9';
const FLAECHE = '#F6F1E6';
const TINTE = '#1E2320';
const TINTE70 = '#55594F';
const GLUT = '#C4542A';
const LINIE = '#CFC6B4';
const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const MONO = "'SF Mono', Menlo, Consolas, monospace";

export function rahmen(opts: { vorschau: string; etikett: string; titel: string; inhalt: string }): string {
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>${esc(opts.titel)}</title></head>
<body style="margin:0;padding:0;background:${PAPIER};">
<div style="display:none;max-height:0;overflow:hidden;">${esc(opts.vorschau)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${PAPIER};"><tr><td align="center" style="padding:28px 14px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;">
<tr><td style="padding:0 0 18px;border-bottom:1.5px solid ${TINTE};">
<img src="${SITE_URL}/assets/logo-dark.png" width="132" height="27" alt="Club Ludwig" style="display:block;border:0;">
</td></tr>
<tr><td style="padding:26px 0 0;font-family:${SANS};color:${TINTE};font-size:16px;line-height:1.55;">
<p style="margin:0 0 8px;font-family:${MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${GLUT};">${esc(opts.etikett)}</p>
<h1 style="margin:0 0 18px;font-family:${SERIF};font-weight:600;font-size:30px;line-height:1.1;color:${TINTE};">${opts.titel}</h1>
${opts.inhalt}
</td></tr>
<tr><td style="padding:28px 0 0;border-top:1.5px solid ${TINTE};font-family:${SANS};font-size:12.5px;line-height:1.6;color:${TINTE70};">
${esc(ANBIETER.name)} · Club Ludwig · ${esc(ANBIETER.strasse)} · ${esc(ANBIETER.ort)}<br>
<a href="mailto:${ANBIETER.email}" style="color:${TINTE70};">${ANBIETER.email}</a> · USt-IdNr. ${ANBIETER.ustId}<br>
<a href="${SITE_URL}/agb/" style="color:${TINTE70};">AGB</a> · <a href="${SITE_URL}/widerruf/" style="color:${TINTE70};">Widerrufsbelehrung</a> ·
<a href="${SITE_URL}/shop/widerrufen/" style="color:${TINTE70};">Vertrag widerrufen</a> · <a href="${SITE_URL}/datenschutz/" style="color:${TINTE70};">Datenschutz</a>
</td></tr></table></td></tr></table></body></html>`;
}

export const absatz = (html: string) => `<p style="margin:0 0 14px;">${html}</p>`;

export const kasten = (html: string) =>
  `<div style="margin:18px 0;padding:16px 18px;background:${FLAECHE};border:1.5px solid ${TINTE};border-radius:6px;">${html}</div>`;

export const knopf = (text: string, href: string) =>
  `<p style="margin:20px 0;"><a href="${esc(href)}" style="display:inline-block;padding:12px 20px;background:${TINTE};color:${PAPIER};border-radius:4px;text-decoration:none;font-weight:600;">${esc(text)}</a></p>`;

export type Posten = {
  name: string;
  /** „M / Schwarz“ */
  variante?: string | null;
  /** Katalog-ID und Name bei Tapstitch – nur für /intern/#shop, nie in Mails an Kunden. */
  id?: string | null;
  tapstitch?: string | null;
  menge: number;
  einzel_cent: number;
  summe_cent: number;
};

const postenName = (p: Posten) => (p.variante ? `${p.name} · ${p.variante}` : p.name);

export function postenTabelle(posten: Posten[], summen: { zwischen: number; versand: number; rabatt: number; gesamt: number }, steuer: string): string {
  const zeilen = posten
    .map(
      (p) => `<tr>
<td style="padding:9px 0;border-bottom:1px dashed ${LINIE};font-family:${SANS};font-size:15px;color:${TINTE};">${esc(p.name)}<br><span style="color:${TINTE70};font-size:13px;">${p.variante ? `${esc(p.variante)} · ` : ''}${p.menge} × ${euro(p.einzel_cent)}</span></td>
<td align="right" style="padding:9px 0;border-bottom:1px dashed ${LINIE};font-family:${MONO};font-size:14px;color:${TINTE};white-space:nowrap;">${euro(p.summe_cent)}</td></tr>`,
    )
    .join('');
  const z = (l: string, w: string, fett = false) =>
    `<tr><td style="padding:4px 0;font-family:${SANS};font-size:${fett ? 16 : 14}px;color:${fett ? TINTE : TINTE70};${fett ? 'font-weight:700;' : ''}">${l}</td><td align="right" style="padding:4px 0;font-family:${MONO};font-size:${fett ? 16 : 14}px;color:${TINTE};${fett ? 'font-weight:700;' : ''}">${w}</td></tr>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 4px;">${zeilen}
${z('Zwischensumme', euro(summen.zwischen))}
${summen.rabatt ? z('Gutschein', '−' + euro(summen.rabatt)) : ''}
${z('Versand', summen.versand ? euro(summen.versand) : 'kostenlos')}
${z('Gesamt', euro(summen.gesamt), true)}
</table><p style="margin:2px 0 0;font-size:13px;color:${TINTE70};">${esc(steuer)}</p>`;
}

export function postenText(posten: Posten[]): string {
  return posten.map((p) => `- ${p.menge} × ${postenName(p)} – ${euro(p.summe_cent)}`).join('\n');
}

export type Adresse = { name?: string | null; line1?: string | null; line2?: string | null; postal_code?: string | null; city?: string | null; state?: string | null; country?: string | null };

const regionen = new Intl.DisplayNames(['de'], { type: 'region' });
export function adresseZeilen(a: Adresse | null | undefined): string[] {
  if (!a) return [];
  return [a.name, a.line1, a.line2, [a.postal_code, a.city].filter(Boolean).join(' '), a.state, a.country ? (regionen.of(a.country) ?? a.country) : null]
    .filter((x): x is string => !!x && x.trim() !== '');
}

/* -------------------------------------------------------------------------- */
/* Rechtstexte – aus den Seiten der Website, nie doppelt geschrieben            */
/* -------------------------------------------------------------------------- */
/*
 * Die Bestellbestätigung muss AGB und Widerrufsbelehrung auf einem dauerhaften
 * Datenträger mitbringen (§ 312f BGB) – also im Wortlaut in der Mail, nicht nur
 * als Link. Quelle sind /agb/ und /widerruf/ (src/pages/…): Die Function liest
 * dort Überschriften und Absätze aus <article class="rechtstext">. Wer die Seiten
 * umbaut, behält diese Hülle.
 */
export type Block = { art: 'h1' | 'h2' | 'p'; text: string };

const ENTITAETEN: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', ndash: '–', mdash: '—', bdquo: '„', ldquo: '“', rdquo: '”' };

export function rechtstextLesen(html: string): Block[] {
  const artikel = html.match(/<article\b[^>]*rechtstext[^>]*>([\s\S]*?)<\/article>/)?.[1];
  if (!artikel) throw new Error('Rechtstext: <article class="rechtstext"> fehlt');
  const bloecke: Block[] = [];
  for (const m of artikel.matchAll(/<(h1|h2|p)\b([^>]*)>([\s\S]*?)<\/\1>/g)) {
    if (/\betikett\b/.test(m[2])) continue;
    const text = m[3]
      .replace(/<br\s*\/?>/g, ' ')
      // Links behalten ihre Adresse – in der Mail klickt niemand auf „Versand & Zahlung“.
      .replace(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, (_, href: string, innen: string) =>
        href.startsWith('mailto:') || href.startsWith('#') ? innen : `${innen} (${href.startsWith('/') ? SITE_URL + href : href})`)
      .replace(/<[^>]+>/g, '')
      .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (e, k: string) =>
        k[0] === '#' ? String.fromCodePoint(parseInt(k.slice(k[1] === 'x' || k[1] === 'X' ? 2 : 1), k[1] === 'x' || k[1] === 'X' ? 16 : 10)) : (ENTITAETEN[k.toLowerCase()] ?? e))
      .replace(/\s+/g, ' ')
      .trim();
    if (text) bloecke.push({ art: m[1] as Block['art'], text });
  }
  if (bloecke.length < 5) throw new Error('Rechtstext: zu wenig Absätze');
  return bloecke;
}

const rechtCache = new Map<string, { zeit: number; b: Block[] }>();

export async function rechtstext(pfad: '/agb/' | '/widerruf/'): Promise<Block[]> {
  const c = rechtCache.get(pfad);
  if (c && Date.now() - c.zeit < 10 * 60_000) return c.b;
  const res = await fetch(`${SITE_URL}${pfad}`);
  if (!res.ok) throw new Error(`Rechtstext ${pfad}: ${res.status}`);
  const b = rechtstextLesen(await res.text());
  rechtCache.set(pfad, { zeit: Date.now(), b });
  return b;
}

export function rechtHtml(bloecke: Block[]): string {
  return `<div style="margin:26px 0 0;padding:18px 0 0;border-top:1px dashed ${LINIE};font-size:13px;line-height:1.55;color:${TINTE70};">
${bloecke
  .map((b) =>
    b.art === 'h1'
      ? `<p style="margin:0 0 10px;font-family:${MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${TINTE};">${esc(b.text)}</p>`
      : b.art === 'h2'
        ? `<p style="margin:12px 0 4px;font-weight:700;color:${TINTE};">${esc(b.text)}</p>`
        : `<p style="margin:0 0 8px;">${esc(b.text)}</p>`,
  )
  .join('')}
</div>`;
}

export function rechtText(bloecke: Block[]): string {
  return bloecke.map((b) => (b.art === 'h1' ? b.text.toUpperCase() : b.art === 'h2' ? `\n${b.text}` : b.text)).join('\n\n');
}

/* -------------------------------------------------------------------------- */
/* Die drei Mails                                                              */
/* -------------------------------------------------------------------------- */

export type Bestellung = {
  id: string;
  nummer: string;
  email: string | null;
  name: string | null;
  adresse: Adresse | null;
  artikel: Posten[];
  zwischensumme_cent: number | null;
  versand_cent: number | null;
  rabatt_cent: number | null;
  summe_cent: number | null;
  bezahlt_at?: string | null;
  created_at?: string;
  sendung?: string | null;
  livemode?: boolean;
};

const vorname = (b: Bestellung) => (b.name ?? '').trim().split(/\s+/)[0] || '';

export async function bestaetigungsMail(b: Bestellung, k: Katalog) {
  const [agb, widerruf] = await Promise.all([rechtstext('/agb/'), rechtstext('/widerruf/')]);
  const summen = {
    zwischen: b.zwischensumme_cent ?? 0,
    versand: b.versand_cent ?? 0,
    rabatt: b.rabatt_cent ?? 0,
    gesamt: b.summe_cent ?? 0,
  };
  const datum = datumZeit(b.bezahlt_at ?? b.created_at ?? Date.now());
  const adresse = adresseZeilen(b.adresse);
  const v = vorname(b);
  const test = b.livemode === false ? '[TEST] ' : '';
  const html = rahmen({
    vorschau: `Bestellung ${b.nummer}: ${euro(summen.gesamt)} – wir lassen sie jetzt für dich fertigen.`,
    etikett: `Bestellung ${b.nummer}`,
    titel: `Danke${v ? `, ${esc(v)}` : ''}!<br><em style="font-style:italic;color:${GLUT};">Ist angekommen.</em>`,
    inhalt: [
      absatz(`Hiermit bestätigen wir deine Bestellung vom ${esc(datum)} und nehmen sie an. Bezahlt ist sie auch – über Stripe.`),
      absatz(esc(k.lieferzeit)),
      postenTabelle(b.artikel, summen, k.steuer),
      adresse.length ? kasten(`<p style="margin:0 0 6px;font-family:${MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${TINTE70};">Lieferadresse</p><p style="margin:0;">${adresse.map(esc).join('<br>')}</p>`) : '',
      absatz(`Sobald dein Paket unterwegs ist, schreiben wir dir mit der Sendungsnummer. Fragen? Antworte einfach auf diese Mail.`),
      absatz(`Du kannst den Vertrag 14 Tage lang widerrufen – am schnellsten über <a href="${SITE_URL}/shop/widerrufen/" style="color:${GLUT};">„Vertrag widerrufen“</a>. Unten stehen unsere AGB und die Widerrufsbelehrung im Wortlaut.`),
      rechtHtml(widerruf),
      rechtHtml(agb),
    ].join('\n'),
  });
  const text = [
    `Danke${v ? `, ${v}` : ''}! Deine Bestellung ${b.nummer} ist angekommen.`,
    `Hiermit bestätigen wir deine Bestellung vom ${datum} und nehmen sie an. Bezahlt ist sie auch – über Stripe.`,
    k.lieferzeit,
    postenText(b.artikel),
    `Zwischensumme: ${euro(summen.zwischen)}${summen.rabatt ? `\nGutschein: −${euro(summen.rabatt)}` : ''}\nVersand: ${summen.versand ? euro(summen.versand) : 'kostenlos'}\nGesamt: ${euro(summen.gesamt)}\n${k.steuer}`,
    adresse.length ? `Lieferadresse:\n${adresse.join('\n')}` : '',
    `Vertrag widerrufen: ${SITE_URL}/shop/widerrufen/`,
    rechtText(widerruf),
    rechtText(agb),
    `${ANBIETER.name} · Club Ludwig · ${ANBIETER.strasse} · ${ANBIETER.ort} · ${ANBIETER.email} · USt-IdNr. ${ANBIETER.ustId}`,
  ].filter(Boolean).join('\n\n');
  return { subject: `${test}Deine Bestellung ${b.nummer} bei Club Ludwig`, html, text };
}

export function versandMail(b: Bestellung) {
  const sendung = (b.sendung ?? '').trim();
  const istLink = /^https?:\/\//i.test(sendung);
  const v = vorname(b);
  const html = rahmen({
    vorschau: `Bestellung ${b.nummer} ist unterwegs.`,
    etikett: `Bestellung ${b.nummer}`,
    titel: `Unterwegs${v ? `, ${esc(v)}` : ''}.<br><em style="font-style:italic;color:${GLUT};">Dein Paket kommt.</em>`,
    inhalt: [
      absatz('Deine Stücke sind fertig und auf dem Weg zu dir.'),
      sendung
        ? istLink
          ? knopf('Sendung verfolgen', sendung)
          : kasten(`<p style="margin:0 0 6px;font-family:${MONO};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${TINTE70};">Sendungsnummer</p><p style="margin:0;font-family:${MONO};font-size:17px;">${esc(sendung)}</p>`)
        : '',
      postenTabelle(b.artikel, { zwischen: b.zwischensumme_cent ?? 0, versand: b.versand_cent ?? 0, rabatt: b.rabatt_cent ?? 0, gesamt: b.summe_cent ?? 0 }, 'Alle Preise inkl. MwSt.'),
      absatz('Kommt etwas beschädigt oder falsch an? Antworte mit einem Foto auf diese Mail – wir kümmern uns.'),
    ].join('\n'),
  });
  const text = [
    `Unterwegs! Deine Bestellung ${b.nummer} ist auf dem Weg zu dir.`,
    sendung ? `Sendung: ${sendung}` : '',
    postenText(b.artikel),
    'Kommt etwas beschädigt oder falsch an? Antworte mit einem Foto auf diese Mail.',
  ].filter(Boolean).join('\n\n');
  return { subject: `Deine Bestellung ${b.nummer} ist unterwegs`, html, text };
}

export type Widerruf = {
  name: string;
  email: string;
  nummer: string;
  umfang: 'alles' | 'teil';
  artikel?: string | null;
  nachricht?: string | null;
  eingang: string;
};

export function widerrufMail(w: Widerruf) {
  const zeit = datumZeit(w.eingang);
  const zeilen: [string, string][] = [
    ['Eingang', zeit],
    ['Name', w.name],
    ['E-Mail', w.email],
    ['Bestellung', w.nummer],
    ['Umfang', w.umfang === 'teil' ? 'Teile der Bestellung' : 'Die ganze Bestellung'],
    ...(w.umfang === 'teil' && w.artikel ? [['Welche Stücke', w.artikel] as [string, string]] : []),
    ...(w.nachricht ? [['Nachricht', w.nachricht] as [string, string]] : []),
  ];
  const html = rahmen({
    vorschau: `Dein Widerruf zu ${w.nummer} ist am ${zeit} bei uns eingegangen.`,
    etikett: 'Widerruf · Eingangsbestätigung',
    titel: 'Dein Widerruf<br><em style="font-style:italic;color:' + GLUT + ';">ist angekommen.</em>',
    inhalt: [
      absatz(`Wir haben deinen Widerruf am ${esc(zeit)} erhalten. Das hast du uns geschickt:`),
      kasten(zeilen.map(([k, v]) => `<p style="margin:0 0 8px;"><span style="font-family:${MONO};font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:${TINTE70};">${esc(k)}</span><br>${esc(v)}</p>`).join('')),
      absatz(`So geht es weiter: Schick die Ware bitte innerhalb von 14 Tagen an ${esc(ANBIETER.name)}, ${esc(ANBIETER.strasse)}, ${esc(ANBIETER.ort)}. Wir erstatten dir den Betrag spätestens 14 Tage nach Eingang deines Widerrufs – aber erst, wenn die Ware zurück ist oder du den Versand nachweist. Die Kosten der Rücksendung trägst du.`),
      absatz('Wir melden uns bei dir. Fragen? Antworte einfach auf diese Mail.'),
    ].join('\n'),
  });
  const text = [
    `Wir haben deinen Widerruf am ${zeit} erhalten. Das hast du uns geschickt:`,
    zeilen.map(([k, v]) => `${k}: ${v}`).join('\n'),
    `Schick die Ware bitte innerhalb von 14 Tagen an ${ANBIETER.name}, ${ANBIETER.strasse}, ${ANBIETER.ort}. Wir erstatten dir den Betrag spätestens 14 Tage nach Eingang deines Widerrufs – aber erst, wenn die Ware zurück ist oder du den Versand nachweist. Die Kosten der Rücksendung trägst du.`,
  ].join('\n\n');
  return { subject: `Eingangsbestätigung: Widerruf ${w.nummer}`, html, text };
}

export const datumZeit = (iso: string | number | Date) =>
  new Date(iso).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Berlin' });

export { MAIL_REPLY_TO };
