/**
 * Interne Mitglieder-Übersicht (/intern/).
 *
 * Anmeldung mit dem App-Konto (Supabase, gleiche Sitzung wie /mein-club/),
 * Daten nur über `club_admin_mitglieder_stand` – die Funktion prüft am Server,
 * ob das Konto Admin ist. Namen kommen von Mitgliedern: nur per textContent
 * einsetzen, nie als HTML.
 */
import { getSupabase } from '../lib/supabase';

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

const zahl = new Intl.NumberFormat('de-DE');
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
  let sortierung: { feld: keyof Mitglied; ab: boolean } = { feld: 'registriert', ab: true };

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

  function rahmen(ziel: HTMLElement, max: number, daten: Tag[]) {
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
      t.textContent = tagKurz.format(alsTag(d.tag));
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

  function balken(ziel: HTMLElement, daten: Tag[]) {
    const max = Math.max(...daten.map((d) => d.neu));
    const { svg, x, y, breite } = rahmen(ziel, max, daten);
    svg.setAttribute('aria-label', `Neue Mitglieder pro Tag, ${daten.length} Tage`);
    const c = { ios: farbe('--c-ios'), android: farbe('--c-android'), ohne: farbe('--c-ohne') };
    const w = Math.max(2, Math.min(18, breite - 2));
    const spalten: SVGGElement[] = [];
    daten.forEach((d, i) => {
      const g = el('g');
      const ohne = d.neu - d.neu_ios - d.neu_android;
      // Von unten: iPhone, Android, noch nicht geöffnet – 2px Fuge zwischen den Stücken.
      let unten = 0;
      const teile: [number, string][] = [
        [d.neu_ios, c.ios],
        [d.neu_android, c.android],
        [ohne, c.ohne],
      ];
      const sichtbar = teile.filter(([n]) => n > 0);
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
        const z: [string | null, string][] = [[null, `${zahl.format(d.neu)} neu`]];
        if (d.neu_ios) z.push([c.ios, `iPhone ${d.neu_ios}`]);
        if (d.neu_android) z.push([c.android, `Android ${d.neu_android}`]);
        if (ohne) z.push([c.ohne, `noch nicht geöffnet ${ohne}`]);
        tippZeigen(ev.clientX, ev.clientY, tagLang.format(alsTag(d.tag)), z);
      });
      spalten.push(g);
      svg.append(g);
    });
    svg.addEventListener('pointerleave', () => {
      spalten.forEach((s) => s.classList.remove('markiert'));
      tippWeg();
    });
  }

  /* ---------- Kacheln ---------- */
  function kacheln(s: Record<string, number>) {
    const ziel = root!.querySelector<HTMLElement>('[data-kacheln]')!;
    const anteil = (n: number) => (s.gesamt ? `${Math.round((n / s.gesamt) * 100)} %` : '');
    const liste: [string, number, string][] = [
      ['Mitglieder', s.gesamt, `${s.premium} mit Premium`],
      ['Neu heute', s.neu_heute, `${s.neu_7} in 7 Tagen · ${s.neu_30} in 30`],
      ['Aktiv heute', s.aktiv_heute, `${anteil(s.aktiv_heute)} aller Mitglieder`],
      ['Aktiv 7 Tage', s.aktiv_7, `${s.aktiv_30} in 30 Tagen`],
      ['iPhone', s.ios, anteil(s.ios)],
      ['Android', s.android, `${anteil(s.android)}${s.ohne ? ` · ${s.ohne} ohne App-Start` : ''}`],
    ];
    ziel.replaceChildren(
      ...liste.map(([titel, wert, neben]) => {
        const k = document.createElement('div');
        k.className = 'kachel';
        const t = document.createElement('span');
        t.className = 'etikett';
        t.textContent = titel;
        const w = document.createElement('span');
        w.className = 'kachel__wert';
        w.textContent = zahl.format(wert);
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
    B = Math.max(300, root!.querySelector<HTMLElement>('[data-chart="gesamt"]')!.clientWidth || 900);
    root!.querySelector('[data-stand]')!.textContent = `Stand ${datumZeit.format(new Date(stand.stand))} · ohne Review-Konto`;
    kacheln(stand.summe);
    linie(root!.querySelector('[data-chart="gesamt"]')!, stand.tage, (d) => d.gesamt, 'Mitglieder', false);
    balken(root!.querySelector('[data-chart="neu"]')!, stand.tage);
    linie(root!.querySelector('[data-chart="aktiv"]')!, stand.tage, (d) => d.aktiv, 'Aktiv');
    tabelle();
  }

  async function laden() {
    const { data, error } = await supabase.rpc('club_admin_mitglieder_stand', { p_tage: tage });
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
  }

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
      stand = null;
      zeige('anmelden');
    }),
  );

  root.querySelectorAll<HTMLButtonElement>('[data-tage]').forEach((b) =>
    b.addEventListener('click', async () => {
      tage = Number(b.dataset.tage);
      root.querySelectorAll('[data-tage]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      await laden();
    }),
  );

  root.querySelector('[data-suche]')!.addEventListener('input', tabelle);
  root.querySelectorAll<HTMLElement>('th[data-sort]').forEach((th) =>
    th.addEventListener('click', () => {
      const feld = th.dataset.sort as keyof Mitglied;
      sortierung = { feld, ab: sortierung.feld === feld ? !sortierung.ab : feld !== 'name' && feld !== 'geworben_von' };
      tabelle();
    }),
  );

  // Breite geändert (Drehen, Fenster): neu zeichnen.
  let breiteVorher = 0;
  new ResizeObserver(() => {
    const w = root.querySelector<HTMLElement>('[data-chart="gesamt"]')?.clientWidth ?? 0;
    if (stand && w && Math.abs(w - breiteVorher) > 20) {
      breiteVorher = w;
      zeichnen();
    }
  }).observe(root);

  // Hell/dunkel umgeschaltet: Farben neu lesen.
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', zeichnen);

  void start();
}
