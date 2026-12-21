/**
 * Interne Mitglieder-Übersicht (/intern/).
 *
 * Anmeldung mit dem App-Konto (Supabase, gleiche Sitzung wie /mein-club/),
 * Daten nur über `club_admin_mitglieder_stand` – die Funktion prüft am Server,
 * ob das Konto Admin ist. Namen kommen von Mitgliedern: nur per textContent
 * einsetzen, nie als HTML.
 */
import { getSupabase } from '../lib/supabase';
import { initNachrichten } from './intern-chat';
import { initMaersche } from './intern-maersche';
import { initShop } from './intern-shop';
import { initLive } from './intern-live';
import { initBlog } from './intern-blog';

type Tag = { tag: string; neu: number; neu_ios: number; neu_android: number; gesamt: number; aktiv: number };
type Mitglied = {
  name: string;
  registriert: string;
  plattform: 'ios' | 'android' | null;
  version: string | null;
  zuletzt: string | null;
  heute: number | null;
  tage_7: number;
  premium: boolean;
  geworben_von: string | null;
};
type Stand = {
  stand: string;
  summe: Record<string, number>;
  tage: Tag[];
  mitglieder: Mitglied[];
};

type Woche = {
  woche: string;
  neu_ohne: number;
  neu_geworben: number;
  neu_partner: number;
  duelle: number;
  duelle_chaos: number;
  duelle_2v2: number;
  duellanten: number;
  ausschreibungen: number;
  ausschreibungen_angenommen: number;
  chat_club: number;
  chat_direkt: number;
  chat_gruppen: number;
  chat_duell: number;
  gruppen_neu: number;
  weg_gewaehlt: number;
  kaeufe: number;
  kaeufe_euro: number;
};
type Statistik = {
  wochen: Woche[];
  werber: { name: string; partner: boolean; geworben: number; laufen: number; zuletzt: string | null }[];
  herkunft_gesamt: { ohne: number; partner: number; geworben: number };
  herkunft_laufen: { ohne: number | null; partner: number | null; geworben: number | null };
  weggefaehrten: { gewaehlt: number; mit_name: number; mit_outfit: number; arten: Record<string, number> | null };
  gruppen: { anzahl: number; mitglieder: number };
  advent: { tag: number; geoeffnet: number }[];
  geld: {
    abos_aktiv: number;
    abos_monat: number;
    abos_jahr: number;
    abos_google: number;
    abos_beendet: number;
    mrr: number;
    geschenkt: number;
    premium_gesamt: number;
    kaeufe_gesamt: number;
    kaeufe_euro: number;
    erstattet: number;
    produkte: { produkt: string; ios: number; android: number; euro: number }[];
  };
  darstellung: {
    gemeldet: number;
    design: Record<string, number> | null;
    palette: Record<string, number> | null;
    schrift: Record<string, number> | null;
  };
};

const zahl = new Intl.NumberFormat('de-DE');
const euro = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const tagKurz = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });
const tagLang = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const datumZeit = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Berlin',
});
const SVG = 'http://www.w3.org/2000/svg';

/** „2026-12-01“ als lokaler Tag (nicht UTC-Mitternacht). */
const alsTag = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

function relativ(iso: string | null): string {
  if (!iso) return '–';
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return `vor ${Math.max(1, min)} Min.`;
  const std = Math.round(min / 60);
  if (std < 24) return `vor ${std} Std.`;
  const t = Math.round(std / 24);
  return t === 1 ? 'gestern' : `vor ${t} Tagen`;
}

function el<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string | number> = {}) {
  const e = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/** Runde Achsenschritte: 1, 2, 5, 10, 20, 50 … */
function schritt(max: number, ziel = 4) {
  const roh = Math.max(1, max) / ziel;
  const p = Math.pow(10, Math.floor(Math.log10(roh)));
  const n = roh / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

export function initIntern() {
  const root = document.querySelector<HTMLElement>('[data-intern]');
  if (!root) return;
  const supabase = getSupabase();
  const tipp = document.querySelector<HTMLElement>('[data-tipp]')!;
  let tage = 90;
  let stand: Stand | null = null;
  let stat: Statistik | null = null;
  let sortierung: { feld: keyof Mitglied; ab: boolean } = { feld: 'registriert', ab: true };

  /*
   * F5 bringt dich dorthin zurück, wo du warst: Scrollposition, Zeitraum,
   * Sortierung und Suche liegen im sessionStorage des Tabs. Der Browser kann
   * das nicht selbst – die Seite ist beim Laden noch leer, die Liste kommt
   * erst nach der Anmeldung. Deshalb stellen wir erst nach dem Zeichnen her.
   */
  const ANSICHT = 'club.intern.ansicht';
  type Ansicht = { tage: number; sortierung: typeof sortierung; suche: string; y: number };
  const ansichtLesen = (): Partial<Ansicht> => {
    try {
      return JSON.parse(sessionStorage.getItem(ANSICHT) ?? '{}');
    } catch {
      return {};
    }
  };
  let ansichtBereit = false; // erst nach dem Wiederherstellen speichern, sonst überschreibt y=0 den Merker
  const ansichtSpeichern = () => {
    if (!ansichtBereit) return;
    const suche = root.querySelector<HTMLInputElement>('[data-suche]')?.value ?? '';
    const alt = ansichtLesen();
    const y = reiter === 'mitglieder' ? Math.round(scrollY) : (alt.y ?? 0); // nur die lange Mitgliederliste merkt sich die Stelle
    try {
      sessionStorage.setItem(ANSICHT, JSON.stringify({ tage, sortierung, suche, y } satisfies Ansicht));
    } catch {
      /* privater Modus o. Ä. – dann eben ohne */
    }
  };
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  {
    const a = ansichtLesen();
    if (typeof a.tage === 'number') tage = a.tage;
    if (a.sortierung?.feld) sortierung = a.sortierung;
    const feld = root.querySelector<HTMLInputElement>('[data-suche]');
    if (feld && typeof a.suche === 'string') feld.value = a.suche;
    root.querySelectorAll('[data-tage]').forEach((x) =>
      x.setAttribute('aria-pressed', String(Number((x as HTMLElement).dataset.tage) === tage)),
    );
  }
  let scrollTakt = 0;
  addEventListener('scroll', () => {
    cancelAnimationFrame(scrollTakt);
    scrollTakt = requestAnimationFrame(ansichtSpeichern);
  }, { passive: true });
  addEventListener('pagehide', ansichtSpeichern);

  const zeige = (name: string) =>
    root.querySelectorAll<HTMLElement>('[data-view]').forEach((v) => (v.hidden = v.dataset.view !== name));

  /* ---------- Tooltip ---------- */
  function tippZeigen(x: number, y: number, kopf: string, zeilen: [string | null, string][]) {
    tipp.replaceChildren();
    const b = document.createElement('b');
    b.textContent = kopf;
    tipp.append(b);
    for (const [farbe, text] of zeilen) {
      const z = document.createElement('div');
      if (farbe) {
        const i = document.createElement('i');
        i.style.background = farbe;
        z.append(i);
      }
      z.append(text);
      tipp.append(z);
    }
    tipp.hidden = false;
    const r = tipp.getBoundingClientRect();
    const links = x + 14 + r.width > innerWidth - 8 ? x - 14 - r.width : x + 14;
    tipp.style.left = `${Math.max(8, links)}px`;
    tipp.style.top = `${Math.max(8, y - r.height - 10)}px`;
  }
  const tippWeg = () => (tipp.hidden = true);

  /* ---------- Diagramme ---------- */
  /** Breite der Diagramme = echte Breite auf dem Bildschirm, damit Schrift nicht schrumpft. */
  let B = 900;
  const H = 220;
  const RAND = { l: 40, r: 8, o: 10, u: 24 };
  const farbe = (name: string) => getComputedStyle(root).getPropertyValue(name).trim();

  function rahmen(ziel: HTMLElement, max: number, daten: { tag: string }[], beschrift: (t: string) => string = (t) => tagKurz.format(alsTag(t))) {
    ziel.replaceChildren();
    const svg = el('svg', { viewBox: `0 0 ${B} ${H}`, role: 'img' });
    const st = schritt(max);
    const oben = Math.max(st, Math.ceil(max / st) * st);
    const y = (v: number) => RAND.o + (H - RAND.o - RAND.u) * (1 - v / oben);
    for (let v = 0; v <= oben; v += st) {
      svg.append(el('line', { class: v === 0 ? 'basis' : 'raster', x1: RAND.l, x2: B - RAND.r, y1: y(v), y2: y(v) }));
      const t = el('text', { class: 'achse', x: RAND.l - 8, y: y(v) + 4, 'text-anchor': 'end' });
      t.textContent = zahl.format(v);
      svg.append(t);
    }
    const breite = (B - RAND.l - RAND.r) / daten.length;
    const x = (i: number) => RAND.l + breite * (i + 0.5);
    // Etwa 6 Datumsbeschriftungen, immer mit dem letzten Tag.
    const jede = Math.max(1, Math.round(daten.length / Math.max(3, Math.floor(B / 140))));
    daten.forEach((d, i) => {
      if ((daten.length - 1 - i) % jede !== 0) return;
      const t = el('text', { class: 'achse', x: x(i), y: H - 6, 'text-anchor': i === daten.length - 1 ? 'end' : 'middle' });
      t.textContent = beschrift(d.tag);
      svg.append(t);
    });
    ziel.append(svg);
    return { svg, y, x, breite };
  }

  /** Index des Tages unter dem Zeiger. */
  function trefferIndex(svg: SVGSVGElement, ev: PointerEvent, n: number) {
    const r = svg.getBoundingClientRect();
    const vx = ((ev.clientX - r.left) / r.width) * B;
    const i = Math.floor(((vx - RAND.l) / (B - RAND.l - RAND.r)) * n);
    return Math.min(n - 1, Math.max(0, i));
  }

  function linie(ziel: HTMLElement, daten: Tag[], wert: (d: Tag) => number, titel: string, minNull = true) {
    const werte = daten.map(wert);
    const max = Math.max(...werte);
    const { svg, x, y } = rahmen(ziel, max, daten);
    svg.setAttribute('aria-label', `${titel}, ${daten.length} Tage`);
    const pfad = werte.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
    if (minNull) svg.append(el('path', { class: 'flaeche', d: `${pfad}L${x(werte.length - 1)},${y(0)}L${x(0)},${y(0)}Z` }));
    svg.append(el('path', { class: 'linie', d: pfad }));
    // Letzter Wert direkt beschriftet.
    const letzte = werte.length - 1;
    svg.append(el('circle', { class: 'punkt', cx: x(letzte), cy: y(werte[letzte]), r: 4 }));

    const kreuz = el('line', { class: 'fadenkreuz', y1: RAND.o, y2: H - RAND.u, visibility: 'hidden' });
    const punkt = el('circle', { class: 'punkt', r: 5, visibility: 'hidden' });
    svg.append(kreuz, punkt);
    svg.addEventListener('pointermove', (ev) => {
      const i = trefferIndex(svg, ev, daten.length);
      kreuz.setAttribute('x1', String(x(i)));
      kreuz.setAttribute('x2', String(x(i)));
      kreuz.setAttribute('visibility', 'visible');
      punkt.setAttribute('cx', String(x(i)));
      punkt.setAttribute('cy', String(y(werte[i])));
      punkt.setAttribute('visibility', 'visible');
      tippZeigen(ev.clientX, ev.clientY, tagLang.format(alsTag(daten[i].tag)), [[null, `${titel}: ${zahl.format(werte[i])}`]]);
    });
    svg.addEventListener('pointerleave', () => {
      kreuz.setAttribute('visibility', 'hidden');
      punkt.setAttribute('visibility', 'hidden');
      tippWeg();
    });
  }

  type Teil = { name: string; farbe: string; wert: (i: number) => number };

  /** Gestapelte Säulen (von unten nach oben in der Reihenfolge von `teile`), Tooltip je Spalte. */
  function stapel(
    ziel: HTMLElement,
    daten: { tag: string }[],
    teile: Teil[],
    o: { titel: string; kopf: (t: string) => string; summe?: (n: number) => string; beschrift?: (t: string) => string; wert?: (n: number) => string },
  ) {
    const fmt = o.wert ?? ((n: number) => zahl.format(n));
    const summen = daten.map((_, i) => teile.reduce((a, t) => a + Math.max(0, t.wert(i)), 0));
    const { svg, x, y, breite } = rahmen(ziel, Math.max(1, ...summen), daten, o.beschrift);
    svg.setAttribute('aria-label', `${o.titel}, ${daten.length} Werte`);
    const w = Math.max(2, Math.min(28, breite - 2));
    const spalten: SVGGElement[] = [];
    daten.forEach((d, i) => {
      const g = el('g');
      let unten = 0;
      const sichtbar = teile.map((t) => [Math.max(0, t.wert(i)), t.farbe] as [number, string]).filter(([n]) => n > 0);
      sichtbar.forEach(([n, f], k) => {
        const y0 = y(unten);
        const y1 = y(unten + n);
        const fuge = k < sichtbar.length - 1 ? 1 : 0;
        const oberstes = k === sichtbar.length - 1;
        const hoehe = Math.max(1, y0 - y1 - fuge * 2);
        const r = oberstes ? Math.min(2, w / 2, hoehe / 2) : 0;
        const x0 = x(i) - w / 2;
        // Oben abgerundet, unten gerade (am Boden verankert).
        const top = y1;
        const d2 = `M${x0},${top + hoehe}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x0 + w - r}Q${x0 + w},${top} ${x0 + w},${top + r}V${top + hoehe}Z`;
        g.append(el('path', { d: d2, fill: f }));
        unten += n;
      });
      // Trefferfläche: ganze Spalte.
      g.append(el('rect', { x: x(i) - breite / 2, y: RAND.o, width: breite, height: H - RAND.o - RAND.u, fill: 'transparent' }));
      g.addEventListener('pointermove', (ev) => {
        spalten.forEach((s) => s.classList.toggle('markiert', s !== g));
        const z: [string | null, string][] = [];
        if (o.summe) z.push([null, o.summe(summen[i])]);
        for (const t of teile) {
          const n = t.wert(i);
          if (n > 0 || teile.length === 1) z.push([teile.length > 1 ? t.farbe : null, `${t.name} ${fmt(n)}`]);
        }
        tippZeigen(ev.clientX, ev.clientY, o.kopf(d.tag), z);
      });
      spalten.push(g);
      svg.append(g);
    });
    svg.addEventListener('pointerleave', () => {
      spalten.forEach((s) => s.classList.remove('markiert'));
      tippWeg();
    });
  }

  function balken(ziel: HTMLElement, daten: Tag[]) {
    stapel(
      ziel,
      daten,
      [
        { name: 'iPhone', farbe: farbe('--c-ios'), wert: (i) => daten[i].neu_ios },
        { name: 'Android', farbe: farbe('--c-android'), wert: (i) => daten[i].neu_android },
        { name: 'noch nicht geöffnet', farbe: farbe('--c-ohne'), wert: (i) => daten[i].neu - daten[i].neu_ios - daten[i].neu_android },
      ],
      { titel: 'Neue Mitglieder pro Tag', kopf: (t) => tagLang.format(alsTag(t)), summe: (n) => `${zahl.format(n)} neu` },
    );
  }

  const wocheKopf = (t: string) => `Woche ab ${tagKurz.format(alsTag(t))}`;

  /** Anteile als ein waagrechter Streifen plus Liste mit Zahl und Prozent. */
  function anteile(ziel: HTMLElement, eintraege: [string, number, string][]) {
    const summe = eintraege.reduce((a, [, n]) => a + n, 0) || 1;
    const streifen = document.createElement('div');
    streifen.className = 'streifen';
    const liste = document.createElement('ul');
    liste.className = 'anteile';
    for (const [name, n, f] of eintraege) {
      if (n <= 0) continue;
      const s = document.createElement('i');
      s.style.background = f;
      s.style.flexGrow = String(n);
      s.title = `${name}: ${zahl.format(n)}`;
      streifen.append(s);
      const li = document.createElement('li');
      const p = document.createElement('i');
      p.style.background = f;
      const t = document.createElement('span');
      t.textContent = name;
      const z = document.createElement('b');
      z.textContent = `${zahl.format(n)} · ${Math.round((n / summe) * 100)} %`;
      li.append(p, t, z);
      liste.append(li);
    }
    ziel.replaceChildren(streifen, liste);
  }

  /** Einfache Tabelle, Inhalte nur per textContent. `zahlen` = Spalten rechtsbündig. */
  function einfacheTabelle(ziel: HTMLElement, kopf: string[], zeilen: string[][], zahlen: number[] = []) {
    const t = document.createElement('table');
    const th = document.createElement('tr');
    kopf.forEach((k, i) => {
      const c = document.createElement('th');
      c.textContent = k;
      if (zahlen.includes(i)) c.className = 'zahl';
      th.append(c);
    });
    const thead = document.createElement('thead');
    thead.append(th);
    const tbody = document.createElement('tbody');
    for (const z of zeilen) {
      const tr = document.createElement('tr');
      z.forEach((v, i) => {
        const c = document.createElement('td');
        c.textContent = v;
        if (zahlen.includes(i)) c.className = 'zahl';
        tr.append(c);
      });
      tbody.append(tr);
    }
    t.append(thead, tbody);
    ziel.replaceChildren(t);
  }

  /* ---------- Kacheln ---------- */
  function kacheln(s: Record<string, number>) {
    const anteil = (n: number) => (s.gesamt ? `${Math.round((n / s.gesamt) * 100)} %` : '');
    const liste: [string, number, string][] = [
      ['Mitglieder', s.gesamt, `${s.premium} mit Premium${s.nie_gelaufen ? ` · ${s.nie_gelaufen} nie gelaufen` : ''}`],
      ['Neu heute', s.neu_heute, `${s.neu_7} in 7 Tagen · ${s.neu_30} in 30`],
      // Anteil an denen, die im letzten Monat gelaufen sind – nie Gelaufene und eingeschlafene alte Konten zählen nicht.
      ['Aktiv heute', s.aktiv_heute, s.aktiv_30 ? `${Math.round((s.aktiv_heute / s.aktiv_30) * 100)} % der Aktiven im Monat` : ''],
      ['Aktiv 7 Tage', s.aktiv_7, `${s.aktiv_30} in 30 Tagen`],
      ['iPhone', s.ios, anteil(s.ios)],
      ['Android', s.android, `${anteil(s.android)}${s.ohne ? ` · ${s.ohne} ohne App-Start` : ''}`],
    ];
    kachelnIn('mitglieder', liste.map(([a, b, c]) => [a, zahl.format(b), c]));
  }

  function kachelnIn(name: string, liste: [string, string, string][]) {
    const ziel = root!.querySelector<HTMLElement>(`[data-kacheln="${name}"]`)!;
    ziel.replaceChildren(
      ...liste.map(([titel, wert, neben]) => {
        const k = document.createElement('div');
        k.className = 'kachel';
        const t = document.createElement('span');
        t.className = 'etikett';
        t.textContent = titel;
        const w = document.createElement('span');
        w.className = 'kachel__wert';
        w.textContent = wert;
        const n = document.createElement('span');
        n.className = 'kachel__neben';
        n.textContent = neben;
        k.append(t, w, n);
        return k;
      }),
    );
  }

  /* ---------- Tabelle ---------- */
  const PLATTFORM = { ios: 'iPhone', android: 'Android' } as const;

  function tabelle() {
    if (!stand) return;
    const such = (root!.querySelector<HTMLInputElement>('[data-suche]')!.value || '').trim().toLowerCase();
    const { feld, ab } = sortierung;
    const zeilen = stand.mitglieder
      .filter((m) => !such || `${m.name} ${m.geworben_von ?? ''}`.toLowerCase().includes(such))
      .sort((a, b) => {
        const va = a[feld] ?? '';
        const vb = b[feld] ?? '';
        const r = typeof va === 'number' || typeof vb === 'number' ? Number(va || 0) - Number(vb || 0) : String(va).localeCompare(String(vb), 'de');
        return ab ? -r : r;
      });
    root!.querySelector('[data-anzahl]')!.textContent = such ? `${zeilen.length} von ${stand.mitglieder.length}` : String(zeilen.length);
    const c = { ios: farbe('--c-ios'), android: farbe('--c-android') };
    const td = (text: string, klasse = '') => {
      const z = document.createElement('td');
      if (klasse) z.className = klasse;
      z.textContent = text;
      return z;
    };
    root!.querySelector('[data-zeilen]')!.replaceChildren(
      ...zeilen.map((m) => {
        const tr = document.createElement('tr');
        const plattform = td(m.plattform ? PLATTFORM[m.plattform] : '–');
        if (m.plattform) {
          const i = document.createElement('i');
          i.className = 'farbe';
          i.style.background = c[m.plattform];
          plattform.prepend(i);
        }
        tr.append(
          td(m.name),
          td(datumZeit.format(new Date(m.registriert))),
          plattform,
          td(m.version ?? '–'),
          td(relativ(m.zuletzt)),
          td(m.heute != null ? zahl.format(m.heute) : '–', 'zahl'),
          td(String(m.tage_7), 'zahl'),
          td(m.premium ? 'Premium' : ''),
          td(m.geworben_von ?? ''),
        );
        return tr;
      }),
    );
    root!.querySelectorAll<HTMLElement>('th[data-sort]').forEach((th) => {
      if (th.dataset.sort === feld) th.setAttribute('aria-sort', ab ? 'descending' : 'ascending');
      else th.removeAttribute('aria-sort');
    });
  }

  /* ---------- Laden ---------- */
  function zeichnen() {
    if (!stand) return;
    // Breite aus der Übersicht selbst – die Diagramme liegen auf drei Reitern, versteckte messen 0.
    B = Math.max(300, root!.querySelector<HTMLElement>('[data-view="app"]')!.clientWidth || 900);
    const standText = `Stand ${datumZeit.format(new Date(stand.stand))} · ohne Review- und Testkonten`;
    root!.querySelectorAll('[data-stand]').forEach((e) => (e.textContent = standText));
    kacheln(stand.summe);
    linie(root!.querySelector('[data-chart="gesamt"]')!, stand.tage, (d) => d.gesamt, 'Mitglieder', false);
    balken(root!.querySelector('[data-chart="neu"]')!, stand.tage);
    linie(root!.querySelector('[data-chart="aktiv"]')!, stand.tage, (d) => d.aktiv, 'Aktiv');
    if (stat) statistik(stat);
    tabelle();
  }

  /* ---------- Herkunft, Nutzung, Geld, Darstellung ---------- */
  function statistik(st: Statistik) {
    const $ = (n: string) => root!.querySelector<HTMLElement>(`[data-chart="${n}"]`)!;
    const w = st.wochen;
    const daten = w.map((x) => ({ tag: x.woche }));
    const c = {
      ohne: farbe('--c-ohne'),
      glut: farbe('--glut'),
      gold: farbe('--gold'),
      blau: farbe('--c-ios'),
      tinte: farbe('--tinte-70'),
    };
    const pz = (n: number | null) => (n == null ? '–' : `${n} %`);

    /* Herkunft */
    const h = st.herkunft_gesamt;
    const hl = st.herkunft_laufen;
    kachelnIn('herkunft', [
      ['Ohne Einladung', zahl.format(h.ohne), `${pz(hl.ohne)} laufen an 3+ Tagen`],
      ['Geworben', zahl.format(h.geworben), `${pz(hl.geworben)} laufen an 3+ Tagen`],
      ['Über Partner', zahl.format(h.partner), `${pz(hl.partner)} laufen an 3+ Tagen`],
    ]);
    stapel($('herkunft'), daten, [
      { name: 'ohne Einladung', farbe: c.ohne, wert: (i) => w[i].neu_ohne },
      { name: 'geworben', farbe: c.glut, wert: (i) => w[i].neu_geworben },
      { name: 'Partner', farbe: c.gold, wert: (i) => w[i].neu_partner },
    ], { titel: 'Neue je Woche nach Herkunft', kopf: wocheKopf, summe: (n) => `${zahl.format(n)} neu` });
    einfacheTabelle(
      root!.querySelector<HTMLElement>('[data-werber]')!,
      ['Werber', 'Geworben', 'Laufen 3+ Tage', 'Zuletzt'],
      st.werber.map((x) => [
        x.partner ? `${x.name} · Partner` : x.name,
        zahl.format(x.geworben),
        zahl.format(x.laufen),
        x.zuletzt ? tagKurz.format(alsTag(x.zuletzt)) : '–',
      ]),
      [1, 2],
    );

    /* Nutzung */
    const summe = (f: (x: Woche) => number) => w.reduce((a, x) => a + f(x), 0);
    const aus = summe((x) => x.ausschreibungen);
    const an = summe((x) => x.ausschreibungen_angenommen);
    const letzte = w[w.length - 1];
    const wg = st.weggefaehrten;
    kachelnIn('nutzung', [
      ['Duelle diese Woche', zahl.format(letzte?.duelle ?? 0), `${letzte?.duellanten ?? 0} Menschen im Duell`],
      ['Ausschreibungen', zahl.format(aus), aus ? `${Math.round((an / aus) * 100)} % angenommen` : 'im Zeitraum'],
      ['Weggefährten', zahl.format(wg.gewaehlt), `${wg.mit_name} mit Namen · ${wg.mit_outfit} mit Outfit`],
      ['Gruppen', zahl.format(st.gruppen.anzahl), `${zahl.format(st.gruppen.mitglieder)} Menschen in Gruppen`],
    ]);
    stapel($('duelle'), daten, [
      { name: 'klassisch', farbe: c.tinte, wert: (i) => w[i].duelle - w[i].duelle_chaos - w[i].duelle_2v2 },
      { name: 'Chaos', farbe: c.glut, wert: (i) => w[i].duelle_chaos },
      { name: '2:2', farbe: c.gold, wert: (i) => w[i].duelle_2v2 },
    ], { titel: 'Duelle je Woche', kopf: wocheKopf, summe: (n) => `${zahl.format(n)} Duelle` });
    stapel($('chats'), daten, [
      { name: 'Direkt', farbe: c.blau, wert: (i) => w[i].chat_direkt },
      { name: 'Club', farbe: c.glut, wert: (i) => w[i].chat_club },
      { name: 'Duell', farbe: c.gold, wert: (i) => w[i].chat_duell },
      { name: 'Gruppen', farbe: c.ohne, wert: (i) => w[i].chat_gruppen },
    ], { titel: 'Chatnachrichten je Woche', kopf: wocheKopf, summe: (n) => `${zahl.format(n)} Nachrichten` });
    const TIER: Record<string, [string, string]> = {
      fuchs: ['Glutfuchs', c.glut],
      otter: ['Bachotter', c.blau],
      murmel: ['Murmeltier', c.gold],
      dohle: ['Alpendohle', c.ohne],
    };
    anteile(
      $('tiere'),
      Object.entries(wg.arten ?? {})
        .sort((a, b) => b[1] - a[1])
        .map(([k, n]) => [TIER[k]?.[0] ?? k, n, TIER[k]?.[1] ?? c.ohne]),
    );
    if (st.advent.length) {
      const ad = st.advent;
      stapel($('advent'), ad.map((a) => ({ tag: String(a.tag) })), [
        { name: 'geöffnet', farbe: c.gold, wert: (i) => ad[i].geoeffnet },
      ], { titel: 'Adventstürchen geöffnet', kopf: (t) => `Türchen ${t}`, beschrift: (t) => t });
    } else $('advent').textContent = 'Noch kein Türchen offen.';

    /* Geld */
    const g = st.geld;
    kachelnIn('geld', [
      ['MRR', euro.format(g.mrr), 'Abos auf den Monat gerechnet'],
      ['Abos aktiv', zahl.format(g.abos_aktiv), `${g.abos_jahr} Jahr · ${g.abos_monat} Monat · ${g.abos_google} Google`],
      ['Premium gesamt', zahl.format(g.premium_gesamt), `${g.geschenkt} geschenkt · Rest Abo/von Hand`],
      ['Käufe', zahl.format(g.kaeufe_gesamt), euro.format(g.kaeufe_euro)],
      ['Erstattet', zahl.format(g.erstattet), `${g.abos_beendet} Abos beendet`],
    ]);
    stapel($('kaeufe'), daten, [
      { name: 'Umsatz', farbe: c.gold, wert: (i) => w[i].kaeufe_euro },
    ], { titel: 'Einmalkäufe je Woche', kopf: (t) => `${wocheKopf(t)} · ${w.find((x) => x.woche === t)?.kaeufe ?? 0} Käufe`, wert: (n) => euro.format(n) });
    einfacheTabelle(
      root!.querySelector<HTMLElement>('[data-produkte]')!,
      ['Produkt', 'iPhone', 'Android', 'Umsatz'],
      g.produkte.map((p) => [p.produkt.replace('de.clubludwig.app.', ''), String(p.ios), String(p.android), euro.format(p.euro)]),
      [1, 2, 3],
    );

    /* Darstellung */
    const d = st.darstellung;
    const NAME: Record<string, string> = {
      marschpass: 'Marschpass',
      klassisch: 'Klassisch',
      dark: 'Dunkel / Nacht',
      light: 'Hell / Papier',
      sand: 'Sand',
      premium: 'Premium (Amber)',
      bordeaux: 'Bordeaux',
    };
    const FARBE: Record<string, string> = {
      marschpass: c.glut,
      klassisch: c.ohne,
      dark: c.tinte,
      light: c.ohne,
      sand: c.gold,
      premium: c.blau,
      bordeaux: '#7a2335',
    };
    const reihe = (r: Record<string, number> | null) =>
      Object.entries(r ?? {})
        .sort((a, b) => b[1] - a[1])
        .map(([k, n]) => [NAME[k] ?? k, n, FARBE[k] ?? c.ohne] as [string, number, string]);
    anteile($('design'), reihe(d.design));
    anteile($('palette'), reihe(d.palette));
    anteile($('schrift'), reihe(d.schrift));
    root!.querySelector('[data-gemeldet]')!.textContent = `${d.gemeldet} Konten, letzte 30 Tage`;
  }

  async function laden() {
    const [{ data, error }, zweite] = await Promise.all([
      supabase.rpc('club_admin_mitglieder_stand', { p_tage: tage }),
      supabase.rpc('club_admin_statistik', { p_wochen: tage <= 30 ? 6 : tage <= 90 ? 13 : 52 }),
    ]);
    stat = zweite.error ? null : (zweite.data as Statistik);
    root!.querySelectorAll<HTMLElement>('[data-statistik]').forEach((x) => (x.hidden = !stat));
    root!.querySelectorAll<HTMLElement>('[data-statistik-fehlt]').forEach((x) => (x.hidden = !!stat));
    if (error) {
      if (/berechtigt/i.test(error.message)) zeige('verboten');
      else {
        zeige('anmelden');
        root!.querySelector('[data-meldung]')!.textContent = `Fehler: ${error.message}`;
      }
      return;
    }
    stand = data as Stand;
    zeige('app');
    zeichnen();
    await nachrichtenStarten();
    if (!ansichtBereit) {
      // Einmal nach dem ersten Zeichnen: dorthin, wo du vor dem Neuladen warst.
      const y = reiter === 'mitglieder' ? (ansichtLesen().y ?? 0) : 0;
      requestAnimationFrame(() => {
        if (y > 0) scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
        ansichtBereit = true;
      });
    }
  }

  /* ---------- Nachrichten (erst nach geprüftem Admin) ---------- */
  let nachrichten: ReturnType<typeof initNachrichten> | null = null;
  let maersche: ReturnType<typeof initMaersche> | null = null;
  let shop: ReturnType<typeof initShop> | null = null;
  let live: ReturnType<typeof initLive> | null = null;
  let blog: ReturnType<typeof initBlog> | null = null;
  const TITEL = {
    mitglieder: 'Mitglieder',
    nutzung: 'Nutzung',
    umsatz: 'Umsatz',
    nachrichten: 'Nachrichten',
    maersche: 'Märsche',
    shop: 'Shop',
    live: 'Live',
    blog: 'Blog',
  } as const;
  /** Reiter mit Zahlen der App – nur dort gilt der Zeitraum und wird gezeichnet. */
  const ZAHLEN = new Set<string>(['mitglieder', 'nutzung', 'umsatz']);
  const hashReiter = location.hash.slice(1);
  let reiter: keyof typeof TITEL = hashReiter in TITEL ? (hashReiter as keyof typeof TITEL) : 'mitglieder';
  function reiterZeigen() {
    root!.querySelectorAll<HTMLElement>('[data-teil]').forEach((t) => (t.hidden = t.dataset.teil !== reiter));
    root!.querySelectorAll<HTMLElement>('[data-nur-zahlen]').forEach((t) => (t.hidden = !ZAHLEN.has(reiter)));
    root!.querySelectorAll<HTMLElement>('[data-reiter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.reiter === reiter)));
    root!.querySelector('[data-titel]')!.textContent = TITEL[reiter];
    const etikett = document.querySelector('[data-etikett]');
    if (etikett) etikett.textContent = `Intern · ${TITEL[reiter]}`;
    nachrichten?.sichtbar(reiter === 'nachrichten');
    void maersche?.sichtbar(reiter === 'maersche');
    void shop?.sichtbar(reiter === 'shop');
    void live?.sichtbar(reiter === 'live');
    void blog?.sichtbar(reiter === 'blog');
    if (ZAHLEN.has(reiter) && stand) zeichnen();
    // Auf dem Telefon den gewählten Reiter in die Leiste holen.
    const leiste = root!.querySelector<HTMLElement>('.reiter');
    const knopf = root!.querySelector<HTMLElement>(`[data-reiter="${reiter}"]`);
    if (leiste && knopf && leiste.scrollWidth > leiste.clientWidth) {
      const l = knopf.getBoundingClientRect().left - leiste.getBoundingClientRect().left + leiste.scrollLeft;
      if (l < leiste.scrollLeft || l + knopf.offsetWidth > leiste.scrollLeft + leiste.clientWidth) leiste.scrollLeft = Math.max(0, l - 24);
    }
  }
  async function nachrichtenStarten() {
    if (!maersche) {
      const punkt = root!.querySelector<HTMLElement>('[data-mr-zaehler]')!;
      maersche = initMaersche(root!.querySelector<HTMLElement>('[data-teil="maersche"]')!, supabase, (n) => {
        punkt.hidden = n === 0;
        punkt.textContent = String(n);
      });
    }
    if (!shop) {
      const punkt = root!.querySelector<HTMLElement>('[data-sh-zaehler]')!;
      shop = initShop(root!.querySelector<HTMLElement>('[data-teil="shop"]')!, supabase, (n) => {
        punkt.hidden = n === 0;
        punkt.textContent = String(n);
      });
    }
    if (!live) {
      const punkt = root!.querySelector<HTMLElement>('[data-lv-zaehler]')!;
      live = initLive(root!.querySelector<HTMLElement>('[data-teil="live"]')!, supabase, (n) => {
        punkt.hidden = n === 0;
        punkt.textContent = String(n);
      });
    }
    if (!blog) {
      const punkt = root!.querySelector<HTMLElement>('[data-bl-zaehler]')!;
      blog = initBlog(root!.querySelector<HTMLElement>('[data-teil="blog"]')!, supabase, (n) => {
        punkt.hidden = n === 0;
        punkt.textContent = String(n);
      });
    }
    if (nachrichten) return;
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    const punkt = root!.querySelector<HTMLElement>('[data-nb-zaehler]')!;
    nachrichten = initNachrichten(root!.querySelector<HTMLElement>('[data-teil="nachrichten"]')!, supabase, data.user.id, (n) => {
      punkt.hidden = n === 0;
      punkt.textContent = n > 99 ? '99+' : String(n);
      document.title = `${n > 0 ? `(${n}) ` : ''}Intern – Club Ludwig`;
    });
    reiterZeigen();
  }
  root.querySelectorAll<HTMLButtonElement>('[data-reiter]').forEach((b) =>
    b.addEventListener('click', () => {
      reiter = b.dataset.reiter as typeof reiter;
      history.replaceState(null, '', reiter === 'mitglieder' ? location.pathname : `#${reiter}`);
      reiterZeigen();
      if (reiter !== 'mitglieder') scrollTo({ top: 0 });
    }),
  );

  async function start() {
    const { data } = await supabase.auth.getSession();
    if (data.session) await laden();
    else zeige('anmelden');
  }

  /* ---------- Ereignisse ---------- */
  root.querySelector<HTMLFormElement>('[data-view="anmelden"]')!.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget as HTMLFormElement);
    const meldung = root.querySelector('[data-meldung]')!;
    meldung.textContent = '';
    const { error } = await supabase.auth.signInWithPassword({
      email: String(f.get('email') || '').trim(),
      password: String(f.get('passwort') || ''),
    });
    if (error) {
      meldung.textContent = 'Anmeldung fehlgeschlagen – E-Mail oder Passwort stimmt nicht.';
      return;
    }
    zeige('laden');
    await laden();
  });

  root.querySelectorAll('[data-abmelden]').forEach((b) =>
    b.addEventListener('click', async () => {
      await supabase.auth.signOut();
      // Sauber neu starten – Live-Kanal und Takt des Chats hängen sonst am alten Konto.
      location.reload();
      stand = null;
      zeige('anmelden');
    }),
  );

  root.querySelectorAll<HTMLButtonElement>('[data-tage]').forEach((b) =>
    b.addEventListener('click', async () => {
      tage = Number(b.dataset.tage);
      root.querySelectorAll('[data-tage]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      await laden();
      ansichtSpeichern();
    }),
  );

  root.querySelector('[data-suche]')!.addEventListener('input', () => {
    tabelle();
    ansichtSpeichern();
  });
  root.querySelectorAll<HTMLElement>('th[data-sort]').forEach((th) =>
    th.addEventListener('click', () => {
      const feld = th.dataset.sort as keyof Mitglied;
      sortierung = { feld, ab: sortierung.feld === feld ? !sortierung.ab : feld !== 'name' && feld !== 'geworben_von' };
      tabelle();
      ansichtSpeichern();
    }),
  );

  // Breite geändert (Drehen, Fenster): neu zeichnen.
  let breiteVorher = 0;
  new ResizeObserver(() => {
    const w = root.querySelector<HTMLElement>('[data-view="app"]')?.clientWidth ?? 0;
    if (stand && w && Math.abs(w - breiteVorher) > 20) {
      breiteVorher = w;
      zeichnen();
    }
  }).observe(root);

  // Hell/dunkel umgeschaltet: Farben neu lesen.
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', zeichnen);

  void start();
}
