/**
 * Live-Ansicht des Shops im internen Bereich (/intern/#live, Simon 13.12.2026: „wer grade von
 * wo auf dem Shop ist – wie bei Shopify im Admin Panel“).
 *
 * Woher die Zahlen kommen: Jede offene Shopseite meldet alle 15 s einen Puls
 * (src/scripts/shop-puls.ts) an /shop/puls. Der Cloudflare-Worker (worker/index.ts) legt den
 * ungefähren Ort aus der IP dazu (Stadt, auf 2 Nachkommastellen gerundet) und schreibt über
 * `shop_puls` in die Datenbank – ohne IP, ohne Cookie. Hier liest nur ein Admin über
 * `club_shop_live()` (prüft am Server). Nach 36 Std. ist alles gelöscht.
 *
 * Karte: Natural Earth (gemeinfrei) über scripts/live-karte.mjs → public/intern/live-karte.json.
 * Die Projektionen hier rechnen genau wie d3-geo dort (geprüft an Köln, Wien, Sydney).
 *
 * Städte, Quellen und Seiten kommen aus dem Netz: nur per textContent, nie als HTML.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { euro } from '../lib/shop-rechnen';
import { LIVE_SELBST_AUS } from './shop-puls';

type Da = {
  id: string;
  seite: string;
  land: string | null;
  stadt: string | null;
  region: string | null;
  lat: number | null;
  lon: number | null;
  geraet: string | null;
  quelle: string | null;
  neu: boolean;
  stueck: number;
  cent: number;
  kasse: boolean;
  seit: string;
  zuletzt: string;
};
type Ereignis = {
  art: 'seite' | 'korb' | 'kasse' | 'bestellung';
  at: string;
  seite?: string | null;
  stadt?: string | null;
  land?: string | null;
  quelle?: string | null;
  neu?: boolean;
  stueck?: number | null;
  cent?: number | null;
  nummer?: string;
  test?: boolean;
  status?: string;
};
type Ort = { stadt: string | null; land: string | null; lat: number | null; lon: number | null; n: number };
type Live = {
  jetzt: string;
  da: Da[];
  fuenf_min: number;
  ereignisse: Ereignis[];
  heute: { aufrufe: number; besuche: number; korb: number; kasse: number; bestellungen: number; umsatz_cent: number; test: number };
  stunden: number[] | null;
  quellen: { name: string; n: number }[];
  geraete: Record<string, number>;
  orte: Ort[];
  seiten: { seite: string; n: number }[];
};
type KarteTeil = { B: number; H: number; land: string; liefer: string; grenzen: string; scale: number; tx: number; ty: number; mitte?: [number, number] };
type Karten = { europa: KarteTeil; welt: KarteTeil };
type Art = 'europa' | 'welt';

const KARTE_MERKER = 'clubludwig.intern.live.karte';
const TAKT_SICHTBAR = 5000;
const TAKT_NEBENBEI = 30000;
const FENSTER_MIN = 30; // Kasse und Kauf: die letzten 30 Minuten

const regionen = new Intl.DisplayNames(['de'], { type: 'region' });
const uhr = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Europe/Berlin' });
const uhrKurz = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const stundeBerlin = new Intl.DateTimeFormat('de-DE', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Berlin' });
const zahl = new Intl.NumberFormat('de-DE');
const SVG = 'http://www.w3.org/2000/svg';

const GERAETE: Record<string, string> = { mobil: 'Handy', tablet: 'Tablet', desktop: 'Computer', unbekannt: 'Unbekannt' };

function knoten<K extends keyof HTMLElementTagNameMap>(tag: K, klasse?: string, text?: string) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
}
function svgKnoten<K extends keyof SVGElementTagNameMap>(tag: K, attr: Record<string, string | number> = {}) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attr)) e.setAttribute(k, String(v));
  return e;
}

/* ---------- Projektionen (wie d3-geo in scripts/live-karte.mjs) ---------- */
const RAD = Math.PI / 180;
function projEuropa(e: KarteTeil, lon: number, lat: number): [number, number] {
  const [m0, m1] = e.mitte ?? [10.5, 50.8];
  const l0 = m0 * RAD, p0 = m1 * RAD, l = lon * RAD, p = lat * RAD;
  const c = Math.cos(l - l0);
  const kk = Math.sqrt(2 / (1 + Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * c));
  return [e.tx + e.scale * kk * Math.cos(p) * Math.sin(l - l0), e.ty - e.scale * kk * (Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * c)];
}
function projWelt(w: KarteTeil, lon: number, lat: number): [number, number] {
  const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
  const la = lon * RAD, ph = lat * RAD;
  const l = Math.asin(M * Math.sin(ph)), l2 = l * l, l6 = l2 * l2 * l2;
  const x = (la * Math.cos(l)) / (M * (A1 + 3 * A2 * l2 + l6 * (7 * A3 + 9 * A4 * l2)));
  const y = l * (A1 + A2 * l2 + l6 * (A3 + A4 * l2));
  return [w.tx + w.scale * x, w.ty - w.scale * y];
}
/** Punkt auf der Karte – oder null, wenn er nicht hineinfällt. */
function punkt(karten: Karten, art: Art, lon: number | null, lat: number | null): [number, number] | null {
  if (lon == null || lat == null) return null;
  const k = karten[art];
  const [x, y] = art === 'europa' ? projEuropa(k, lon, lat) : projWelt(k, lon, lat);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 4 || y < 4 || x > k.B - 4 || y > k.H - 4) return null;
  return [x, y];
}

/* ---------- Texte ---------- */
function flagge(cc: string | null | undefined) {
  if (!cc || !/^[A-Z]{2}$/.test(cc)) return '🌐';
  return String.fromCodePoint(...[...cc].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}
function landName(cc: string | null | undefined) {
  if (!cc) return '';
  try {
    return regionen.of(cc) ?? cc;
  } catch {
    return cc;
  }
}
function ortText(stadt: string | null | undefined, land: string | null | undefined) {
  if (stadt && land) return `${stadt}, ${landName(land)}`;
  return stadt || landName(land) || 'Ort unbekannt';
}
function ausWo(stadt: string | null | undefined, land: string | null | undefined) {
  if (stadt) return `aus ${stadt}`;
  if (land) return `aus ${landName(land)}`;
  return '';
}
function vorZeit(iso: string, jetzt: number) {
  const s = Math.max(0, Math.round((jetzt - Date.parse(iso)) / 1000));
  if (s < 50) return 'gerade eben';
  const m = Math.round(s / 60);
  if (m < 60) return `vor ${m} Min`;
  return uhrKurz.format(new Date(iso));
}
function seitDauer(iso: string, jetzt: number) {
  const s = Math.max(0, Math.round((jetzt - Date.parse(iso)) / 1000));
  if (s < 60) return `seit ${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `seit ${m} Min`;
  return `seit ${Math.floor(m / 60)} Std ${m % 60} Min`;
}
function stueckText(n: number) {
  return n === 1 ? '1 Stück' : `${zahl.format(n)} Stück`;
}

export function initLive(root: HTMLElement, supabase: SupabaseClient, zaehler: (n: number) => void) {
  let sichtbarAn = false;
  let laeuft = false;
  let uhrwerk: ReturnType<typeof setTimeout> | null = null;
  let karten: Karten | null = null;
  let kartenLaden: Promise<void> | null = null;
  let namen: Map<string, string> | null = null;
  let stand: Live | null = null;
  let geholtAm = 0;
  let gesehen: Set<string> | null = null;
  let art: Art = 'europa';
  try {
    if (localStorage.getItem(KARTE_MERKER) === 'welt') art = 'welt';
  } catch {
    /* ohne Speicher: Europa */
  }

  /* ---------- Gerüst ---------- */
  const kopf = knoten('div', 'lv-kopf');
  const jetztBox = knoten('div', 'lv-jetzt');
  const jetztPunkt = knoten('span', 'lv-livepunkt');
  const jetztZahl = knoten('b', 'lv-jetzt-zahl', '–');
  const jetztWort = knoten('span', 'lv-jetzt-wort', 'gerade im Shop');
  jetztBox.append(jetztPunkt, jetztZahl, jetztWort);
  const nebenzeile = knoten('p', 'lv-neben etikett', 'Verbinde …');
  const selbst = knoten('label', 'lv-selbst');
  const selbstHaken = document.createElement('input');
  selbstHaken.type = 'checkbox';
  try {
    selbstHaken.checked = localStorage.getItem(LIVE_SELBST_AUS) === '1';
  } catch {
    selbstHaken.disabled = true;
  }
  selbstHaken.addEventListener('change', () => {
    try {
      if (selbstHaken.checked) localStorage.setItem(LIVE_SELBST_AUS, '1');
      else localStorage.removeItem(LIVE_SELBST_AUS);
    } catch {
      /* nichts */
    }
  });
  selbst.append(selbstHaken, document.createTextNode(' Diesen Browser im Shop nicht mitzählen'));
  const kopfLinks = knoten('div', 'lv-kopf-links');
  kopfLinks.append(jetztBox, nebenzeile);
  kopf.append(kopfLinks, selbst);

  const meldung = knoten('p', 'meldung lv-meldung');

  // Karte
  const karteBox = knoten('section', 'lv-box lv-karte');
  const karteKopf = knoten('div', 'lv-box-kopf');
  karteKopf.append(knoten('h3', 'lv-h3 etikett', 'Wo sie sind'));
  const schalter = knoten('div', 'lv-schalter');
  schalter.setAttribute('role', 'group');
  schalter.setAttribute('aria-label', 'Kartenausschnitt');
  const knopfEuropa = knoten('button', '', 'Europa');
  const knopfWelt = knoten('button', '', 'Welt');
  for (const [k, a] of [[knopfEuropa, 'europa'], [knopfWelt, 'welt']] as const) {
    k.type = 'button';
    k.addEventListener('click', () => {
      art = a;
      try {
        localStorage.setItem(KARTE_MERKER, a);
      } catch {
        /* nichts */
      }
      kartenRahmen();
      karteZeichnen();
    });
  }
  schalter.append(knopfEuropa, knopfWelt);
  karteKopf.append(schalter);
  const karteFlaeche = knoten('div', 'lv-karte-flaeche');
  const svg = svgKnoten('svg', { class: 'lv-svg', role: 'img', 'aria-label': 'Karte mit den Orten der Besuche' });
  const gLand = svgKnoten('path', { class: 'lv-land' });
  const gLiefer = svgKnoten('path', { class: 'lv-liefer' });
  const gGrenzen = svgKnoten('path', { class: 'lv-grenzen' });
  const gHeute = svgKnoten('g', { class: 'lv-heute' });
  const gDa = svgKnoten('g', { class: 'lv-da' });
  const gSchilder = svgKnoten('g', { class: 'lv-schilder' });
  svg.append(gLand, gLiefer, gGrenzen, gHeute, gDa, gSchilder);
  karteFlaeche.append(svg);
  const karteFuss = knoten('div', 'lv-karte-fuss');
  const legende = knoten('p', 'lv-legende');
  const lJetzt = knoten('span', 'lv-leg lv-leg--jetzt', 'jetzt da');
  const lHeute = knoten('span', 'lv-leg lv-leg--heute', 'heute da gewesen');
  const lLiefer = knoten('span', 'lv-leg lv-leg--liefer', 'Lieferländer');
  legende.append(lJetzt, lHeute, lLiefer);
  const draussen = knoten('button', 'lv-draussen');
  draussen.type = 'button';
  draussen.hidden = true;
  draussen.addEventListener('click', () => knopfWelt.click());
  karteFuss.append(legende, draussen);
  karteBox.append(karteKopf, karteFlaeche, karteFuss);

  // Seite rechts: Verhalten + Heute
  const seite = knoten('div', 'lv-seite');
  const verhaltenBox = knoten('section', 'lv-box');
  verhaltenBox.append(knoten('h3', 'lv-h3 etikett', 'Was sie gerade tun'));
  const trichter = knoten('ol', 'lv-trichter');
  verhaltenBox.append(trichter);
  const heuteBox = knoten('section', 'lv-box');
  heuteBox.append(knoten('h3', 'lv-h3 etikett', 'Heute'));
  const kacheln = knoten('div', 'lv-kacheln');
  const stundenBox = knoten('div', 'lv-stunden');
  const stundenAchse = knoten('div', 'lv-achse');
  for (const s of ['0', '6', '12', '18', '24 Uhr']) stundenAchse.append(knoten('span', '', s));
  const testZeile = knoten('p', 'lv-klein');
  heuteBox.append(kacheln, stundenBox, stundenAchse, testZeile);
  seite.append(verhaltenBox, heuteBox);

  const raster = knoten('div', 'lv-raster');
  raster.append(karteBox, seite);

  // Listen
  const daBox = knoten('section', 'lv-box');
  const daKopf = knoten('h3', 'lv-h3 etikett', 'Gerade da');
  const daListe = knoten('ul', 'lv-liste');
  daBox.append(daKopf, daListe);
  const feedBox = knoten('section', 'lv-box');
  feedBox.append(knoten('h3', 'lv-h3 etikett', 'Was passiert'));
  const feedListe = knoten('ul', 'lv-feed');
  feedBox.append(feedListe);
  const zwei = knoten('div', 'lv-zwei');
  zwei.append(daBox, feedBox);

  const quellenBox = knoten('section', 'lv-box');
  quellenBox.append(knoten('h3', 'lv-h3 etikett', 'Woher sie kommen · heute'));
  const quellenListe = knoten('ul', 'lv-balken');
  quellenBox.append(quellenListe);
  const geraeteBox = knoten('section', 'lv-box');
  geraeteBox.append(knoten('h3', 'lv-h3 etikett', 'Geräte · heute'));
  const geraeteListe = knoten('ul', 'lv-balken');
  geraeteBox.append(geraeteListe);
  const seitenBox = knoten('section', 'lv-box');
  seitenBox.append(knoten('h3', 'lv-h3 etikett', 'Meistgesehen · heute'));
  const seitenListe = knoten('ul', 'lv-balken');
  seitenBox.append(seitenListe);
  const drei = knoten('div', 'lv-drei');
  drei.append(quellenBox, geraeteBox, seitenBox);

  const hinweis = knoten(
    'p',
    'lv-hinweis',
    'Gezählt wird jede offene Shopseite (Puls alle 15 s, ohne Cookie, ohne IP). Der Ort ist ungefähr – Cloudflare schätzt ihn aus der IP, oft die Stadt des Netzbetreibers. Nach 36 Stunden ist alles gelöscht.',
  );

  root.replaceChildren(kopf, meldung, raster, zwei, drei, hinweis);

  /* ---------- Hilfen ---------- */
  function seitenName(pfad: string | null | undefined) {
    if (!pfad) return 'Shop';
    const teile = pfad.replace(/^\/shop\/?/, '').split('/').filter(Boolean);
    if (teile.length === 0) return 'Shop-Übersicht';
    if (teile[0] === 'danke') return 'Danke-Seite nach dem Kauf';
    if (teile[0] === 'widerrufen') return 'Widerruf';
    const name = namen?.get(teile[0]);
    return name ?? `/${teile.join('/')}/`;
  }
  function istProdukt(pfad: string | null | undefined) {
    const teil = (pfad ?? '').replace(/^\/shop\/?/, '').split('/').filter(Boolean)[0];
    return !!teil && !!namen?.has(teil);
  }

  async function nebenbeiLaden() {
    if (!namen) {
      try {
        const r = await fetch('/shop/katalog.json', { cache: 'no-store' });
        const k = (await r.json()) as { produkte?: { id: string; name: string }[] };
        namen = new Map((k.produkte ?? []).map((p) => [p.id, p.name.replace(/^Club Ludwig\s+/, '')]));
      } catch {
        namen = new Map();
      }
    }
    if (!karten && !kartenLaden) {
      kartenLaden = fetch('/intern/live-karte.json')
        .then((r) => r.json())
        .then((k: Karten) => {
          karten = k;
          kartenRahmen();
          karteZeichnen();
        })
        .catch(() => {
          kartenLaden = null;
        });
    }
  }

  function kartenRahmen() {
    knopfEuropa.setAttribute('aria-pressed', String(art === 'europa'));
    knopfWelt.setAttribute('aria-pressed', String(art === 'welt'));
    if (!karten) return;
    const k = karten[art];
    svg.setAttribute('viewBox', `0 0 ${k.B} ${k.H}`);
    gLand.setAttribute('d', k.land);
    gLiefer.setAttribute('d', k.liefer);
    gGrenzen.setAttribute('d', k.grenzen);
    karteFlaeche.dataset.art = art;
  }

  function karteZeichnen() {
    gHeute.replaceChildren();
    gDa.replaceChildren();
    gSchilder.replaceChildren();
    if (!karten || !stand) return;
    const k = karten[art];
    // Größen in Bildschirmpunkten rechnen – die Karte ist am Handy dreimal kleiner als am PC.
    const px = k.B / (karteFlaeche.clientWidth || 720);

    // Heute da gewesen (blass, nach Anzahl)
    for (const o of stand.orte) {
      const p = punkt(karten, art, o.lon, o.lat);
      if (!p) continue;
      const c = svgKnoten('circle', { cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: ((2.5 + 1.6 * Math.sqrt(o.n)) * px).toFixed(1), class: 'lv-ort' });
      const t = svgKnoten('title');
      t.textContent = `${ortText(o.stadt, o.land)} · heute ${o.n === 1 ? '1 Besuch' : `${o.n} Besuche`}`;
      c.append(t);
      gHeute.append(c);
    }

    // Jetzt da – zusammengefasst je Ort
    const gruppen = new Map<string, { stadt: string | null; land: string | null; lat: number | null; lon: number | null; n: number; korb: boolean }>();
    for (const d of stand.da) {
      const key = `${d.stadt ?? ''}|${d.land ?? ''}|${d.lat ?? ''}|${d.lon ?? ''}`;
      const g = gruppen.get(key) ?? { stadt: d.stadt, land: d.land, lat: d.lat, lon: d.lon, n: 0, korb: false };
      g.n += 1;
      g.korb ||= d.stueck > 0 || d.kasse;
      gruppen.set(key, g);
    }
    let aussen = 0;
    const schilder: { x: number; y: number; r: number; n: number; text: string }[] = [];
    for (const g of gruppen.values()) {
      const p = punkt(karten, art, g.lon, g.lat);
      if (!p) {
        if (g.lat != null && g.lon != null) aussen += g.n;
        continue;
      }
      const r = (5 + 2 * Math.sqrt(g.n - 1)) * px;
      const x = p[0].toFixed(1), y = p[1].toFixed(1);
      const ring = svgKnoten('circle', { cx: x, cy: y, r: r.toFixed(1), class: 'lv-ring' });
      const kern = svgKnoten('circle', { cx: x, cy: y, r: r.toFixed(1), class: g.korb ? 'lv-kern lv-kern--korb' : 'lv-kern' });
      const t = svgKnoten('title');
      t.textContent = `${ortText(g.stadt, g.land)} · jetzt ${g.n}`;
      kern.append(t);
      gDa.append(ring, kern);
      const name = g.stadt ?? landName(g.land);
      if (name) schilder.push({ x: p[0], y: p[1], r, n: g.n, text: g.n > 1 ? `${name} · ${g.n}` : name });
    }

    // Ortsschilder: rechts, links, darunter oder darüber – wo nichts liegt. Passt nichts, bleibt nur der Punkt (Tooltip).
    const fs = 13 * px;
    const luft = 5 * px;
    gSchilder.setAttribute('font-size', fs.toFixed(1));
    gSchilder.setAttribute('stroke-width', (3.5 * px).toFixed(1));
    const belegt = schilder.map((s) => [s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r]);
    const frei = (b: number[]) =>
      b[0] >= 0 && b[1] >= 0 && b[2] <= k.B && b[3] <= k.H && belegt.every((o) => b[2] <= o[0] || b[0] >= o[2] || b[3] <= o[1] || b[1] >= o[3]);
    for (const s of [...schilder].sort((a, b) => b.n - a.n).slice(0, 14)) {
      const w = s.text.length * 0.58 * fs, h = fs * 1.15;
      const wahl: [number, number, 'start' | 'end' | 'middle', number[]][] = [
        [s.x + s.r + luft, s.y + fs * 0.36, 'start', [s.x + s.r + luft, s.y - h / 2, s.x + s.r + luft + w, s.y + h / 2]],
        [s.x - s.r - luft, s.y + fs * 0.36, 'end', [s.x - s.r - luft - w, s.y - h / 2, s.x - s.r - luft, s.y + h / 2]],
        [s.x, s.y + s.r + luft + fs * 0.8, 'middle', [s.x - w / 2, s.y + s.r + luft, s.x + w / 2, s.y + s.r + luft + h]],
        [s.x, s.y - s.r - luft - fs * 0.25, 'middle', [s.x - w / 2, s.y - s.r - luft - h, s.x + w / 2, s.y - s.r - luft]],
      ];
      const platz = wahl.find((w4) => frei(w4[3]));
      if (!platz) continue;
      belegt.push(platz[3]);
      const text = svgKnoten('text', { x: platz[0].toFixed(1), y: platz[1].toFixed(1), 'text-anchor': platz[2], class: 'lv-schild' });
      text.textContent = s.text;
      gSchilder.append(text);
    }
    draussen.hidden = art !== 'europa' || aussen === 0;
    draussen.textContent = aussen === 1 ? '+ 1 außerhalb Europas – Welt zeigen' : `+ ${aussen} außerhalb Europas – Welt zeigen`;
  }

  function trichterZeichnen(s: Live, jetzt: number) {
    const grenze = jetzt - FENSTER_MIN * 60_000;
    const stoebern = s.da.filter((d) => !d.kasse && d.stueck === 0).length;
    const korb = s.da.filter((d) => !d.kasse && d.stueck > 0);
    const kasse = s.ereignisse.filter((e) => e.art === 'kasse' && Date.parse(e.at) >= grenze).length;
    const kaeufe = s.ereignisse.filter((e) => e.art === 'bestellung' && Date.parse(e.at) >= grenze && e.status !== 'wartet');
    const echt = kaeufe.filter((e) => !e.test).length;
    const test = kaeufe.length - echt;
    const korbWert = korb.reduce((x, d) => x + d.cent, 0);
    const stufen: [string, string, string, boolean][] = [
      ['Stöbern', String(stoebern), 'jetzt', false],
      ['Warenkorb', String(korb.length), korb.length ? `jetzt · ${euro(korbWert)}` : 'jetzt', korb.length > 0],
      ['Zur Kasse', String(kasse), `letzte ${FENSTER_MIN} Min`, kasse > 0],
      ['Gekauft', String(echt), test ? `letzte ${FENSTER_MIN} Min · +${test} Test` : `letzte ${FENSTER_MIN} Min`, echt > 0],
    ];
    trichter.replaceChildren(
      ...stufen.map(([name, n, unter, an]) => {
        const li = knoten('li', an ? 'lv-stufe lv-stufe--an' : 'lv-stufe');
        li.append(knoten('span', 'lv-stufe-n', n), knoten('span', 'lv-stufe-name', name), knoten('span', 'lv-stufe-unter etikett', unter));
        return li;
      }),
    );
  }

  function heuteZeichnen(s: Live) {
    const h = s.heute;
    const quote = h.besuche > 0 && h.bestellungen > 0 ? `${((h.bestellungen / h.besuche) * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} % der Besuche` : '';
    const werte: [string, string, string][] = [
      ['Besuche', zahl.format(h.besuche), ''],
      ['Seitenaufrufe', zahl.format(h.aufrufe), ''],
      ['In den Korb', zahl.format(h.korb), ''],
      ['Zur Kasse', zahl.format(h.kasse), ''],
      ['Bestellungen', zahl.format(h.bestellungen), quote],
      ['Umsatz', euro(h.umsatz_cent), 'ohne Erstattungen'],
    ];
    kacheln.replaceChildren(
      ...werte.map(([name, wert, unter]) => {
        const k = knoten('div', 'lv-kachel');
        k.append(knoten('span', 'lv-kachel-wert', wert), knoten('span', 'lv-kachel-name etikett', name));
        if (unter) k.append(knoten('span', 'lv-kachel-unter', unter));
        return k;
      }),
    );
    const stunden = s.stunden ?? Array(24).fill(0);
    const hoch = Math.max(1, ...stunden);
    const jetztStd = Number(stundeBerlin.format(new Date(s.jetzt)));
    stundenBox.replaceChildren(
      ...stunden.map((n, i) => {
        const b = knoten('span', i === jetztStd ? 'lv-stunde lv-stunde--jetzt' : i > jetztStd ? 'lv-stunde lv-stunde--kommt' : 'lv-stunde');
        b.style.setProperty('--h', `${n === 0 ? 0 : Math.max(6, (n / hoch) * 100)}%`);
        b.title = `${i} Uhr: ${n === 1 ? '1 Aufruf' : `${n} Aufrufe`}`;
        return b;
      }),
    );
    testZeile.textContent = h.test > 0 ? `Dazu ${h.test === 1 ? '1 Testbestellung' : `${h.test} Testbestellungen`} – zählt nirgends mit.` : '';
    testZeile.hidden = h.test === 0;
  }

  function daZeichnen(s: Live, jetzt: number) {
    daKopf.textContent = s.da.length ? `Gerade da · ${s.da.length === 1 ? '1 offene Seite' : `${s.da.length} offene Seiten`}` : 'Gerade da';
    if (!s.da.length) {
      daListe.replaceChildren(knoten('li', 'lv-leer', s.fuenf_min > 0 ? `Gerade niemand. In den letzten 5 Min: ${s.fuenf_min}.` : 'Gerade niemand im Shop.'));
      return;
    }
    // Wer kauft, zuerst; dann wer am längsten da ist.
    const reihe = [...s.da].sort((a, b) => Number(b.kasse) - Number(a.kasse) || Number(b.stueck > 0) - Number(a.stueck > 0) || Date.parse(a.seit) - Date.parse(b.seit));
    daListe.replaceChildren(
      ...reihe.map((d) => {
        const li = knoten('li', d.kasse || d.stueck > 0 ? 'lv-person lv-person--korb' : 'lv-person');
        const ort = knoten('div', 'lv-person-ort');
        ort.append(knoten('span', 'lv-flagge', flagge(d.land)), knoten('span', 'lv-ort-name', ortText(d.stadt, d.land)));
        const was = knoten('div', 'lv-person-was');
        was.append(knoten('span', istProdukt(d.seite) ? 'lv-seite lv-seite--produkt' : 'lv-seite', seitenName(d.seite)));
        if (d.kasse) was.append(knoten('span', 'lv-marke lv-marke--kasse', 'an der Kasse'));
        else if (d.stueck > 0) was.append(knoten('span', 'lv-marke lv-marke--korb', `Korb · ${stueckText(d.stueck)} · ${euro(d.cent)}`));
        const meta = [d.quelle ?? (d.neu ? 'direkt' : null), GERAETE[d.geraet ?? 'unbekannt'] ?? d.geraet, seitDauer(d.seit, jetzt)].filter(Boolean).join(' · ');
        li.append(ort, was, knoten('div', 'lv-person-meta etikett', meta));
        return li;
      }),
    );
  }

  function feedSatz(e: Ereignis): string {
    const wer = ['Jemand', ausWo(e.stadt, e.land)].filter(Boolean).join(' ');
    switch (e.art) {
      case 'seite': {
        const pfad = e.seite ?? '';
        let satz: string;
        if (istProdukt(pfad)) satz = `${wer} sieht sich „${seitenName(pfad)}“ an`;
        else if (/^\/shop\/danke/.test(pfad)) satz = `${wer} ist auf der Danke-Seite`;
        else if (/^\/shop\/widerrufen/.test(pfad)) satz = `${wer} öffnet den Widerruf`;
        else satz = `${wer} ist auf der Shop-Übersicht`;
        if (e.neu) satz += e.quelle ? ` · neu über ${e.quelle}` : ' · neuer Besuch';
        return satz;
      }
      case 'korb':
        return `${wer} legt ${stueckText(e.stueck ?? 1)} in den Warenkorb${e.cent ? ` · Korb ${euro(e.cent)}` : ''}`;
      case 'kasse':
        return `${wer} geht zur Kasse${e.cent ? ` · ${stueckText(e.stueck ?? 0)}, ${euro(e.cent)}` : ''}`;
      case 'bestellung':
        return `Bestellung ${e.nummer ?? ''} ${ausWo(e.stadt, e.land)}${e.cent ? ` · ${stueckText(e.stueck ?? 0)}, ${euro(e.cent)}` : ''}`.replace(/\s+/g, ' ').trim();
    }
  }

  function feedZeichnen(s: Live, jetzt: number) {
    const schluessel = (e: Ereignis) => `${e.art}|${e.at}|${e.nummer ?? ''}`;
    const neuGesehen = new Set(s.ereignisse.map(schluessel));
    if (!s.ereignisse.length) {
      feedListe.replaceChildren(knoten('li', 'lv-leer', 'In den letzten 12 Stunden ist nichts passiert.'));
    } else {
      feedListe.replaceChildren(
        ...s.ereignisse.slice(0, 40).map((e) => {
          const li = knoten('li', `lv-ereignis lv-ereignis--${e.art}`);
          if (gesehen && !gesehen.has(schluessel(e))) li.classList.add('lv-ereignis--frisch');
          const zeile = knoten('p', 'lv-ereignis-satz', feedSatz(e));
          if (e.art === 'bestellung' && e.test) zeile.append(knoten('span', 'lv-marke lv-marke--test', 'Test'));
          if (e.art === 'bestellung' && e.status === 'erstattet') zeile.append(knoten('span', 'lv-marke', 'erstattet'));
          li.append(knoten('span', 'lv-ereignis-zeit etikett', vorZeit(e.at, jetzt)), zeile);
          return li;
        }),
      );
    }
    gesehen = neuGesehen;
  }

  function balkenZeichnen(liste: HTMLElement, eintraege: [string, number, boolean?][], leer: string) {
    if (!eintraege.length) {
      liste.replaceChildren(knoten('li', 'lv-leer', leer));
      return;
    }
    const summe = eintraege.reduce((x, [, n]) => x + n, 0) || 1;
    liste.replaceChildren(
      ...eintraege.map(([name, n, hervor]) => {
        const li = knoten('li', 'lv-zeile');
        li.style.setProperty('--anteil', `${(n / summe) * 100}%`);
        li.append(knoten('span', hervor ? 'lv-zeile-name lv-zeile-name--produkt' : 'lv-zeile-name', name), knoten('span', 'lv-zeile-n', zahl.format(n)));
        return li;
      }),
    );
  }

  function zeichnen() {
    const s = stand;
    if (!s) return;
    const jetzt = Date.parse(s.jetzt) || Date.now();
    jetztZahl.textContent = zahl.format(s.da.length);
    jetztWort.textContent = s.da.length === 1 ? 'Person gerade im Shop' : 'gerade im Shop';
    jetztBox.classList.toggle('lv-jetzt--an', s.da.length > 0);
    nebenzeile.textContent = `${zahl.format(s.fuenf_min)} in den letzten 5 Min · Stand ${uhr.format(new Date(jetzt))}`;
    zaehler(s.da.length);
    trichterZeichnen(s, jetzt);
    heuteZeichnen(s);
    daZeichnen(s, jetzt);
    feedZeichnen(s, jetzt);
    balkenZeichnen(quellenListe, s.quellen.map((q) => [q.name === 'direkt' ? 'Direkt / unbekannt' : q.name, q.n]), 'Heute noch keine Besuche.');
    balkenZeichnen(
      geraeteListe,
      Object.entries(s.geraete)
        .sort((a, b) => b[1] - a[1])
        .map(([g, n]) => [GERAETE[g] ?? g, n]),
      'Heute noch keine Besuche.',
    );
    balkenZeichnen(seitenListe, s.seiten.map((x) => [seitenName(x.seite), x.n, istProdukt(x.seite)]), 'Heute noch keine Aufrufe.');
    karteZeichnen();
  }

  /* ---------- Abfragen ---------- */
  async function holen() {
    const { data, error } = await supabase.rpc('club_shop_live');
    if (error) {
      meldung.textContent = /berechtigt/i.test(error.message) ? 'Nur für Admins.' : `Live-Daten nicht geladen: ${error.message}`;
      return;
    }
    meldung.textContent = '';
    stand = data as Live;
    geholtAm = Date.now();
    zeichnen();
  }

  function planen() {
    if (uhrwerk) clearTimeout(uhrwerk);
    uhrwerk = null;
    if (document.hidden) return;
    uhrwerk = setTimeout(takt, sichtbarAn ? TAKT_SICHTBAR : TAKT_NEBENBEI);
  }
  async function takt() {
    if (laeuft) return;
    laeuft = true;
    try {
      await holen();
    } finally {
      laeuft = false;
      planen();
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) planen();
    else void takt();
  });

  let breite = 0;
  new ResizeObserver(() => {
    const b = karteFlaeche.clientWidth;
    if (b && Math.abs(b - breite) > 8) {
      breite = b;
      karteZeichnen();
    }
  }).observe(karteFlaeche);

  kartenRahmen();
  void takt();

  return {
    async sichtbar(an: boolean) {
      const vorher = sichtbarAn;
      sichtbarAn = an;
      if (an) {
        await nebenbeiLaden();
        if (stand) zeichnen();
        if (!vorher) {
          if (Date.now() - geholtAm > 4000) void takt();
          else planen();
        }
      } else {
        planen();
      }
    },
  };
}
