/**
 * Märsche im internen Bereich (/intern/#maersche, Simon 11.12.2026): eingetragene Termine
 * prüfen und Termine bearbeiten – wie in der App (Einstellungen → Admin → Eingetragene Termine,
 * MarschBearbeiten.tsx; Rückmeldungen der Art `termin`).
 *
 * Gleiche Wege wie die App (ClubLudwigAppV2, src/lib/supabase.ts):
 *   club_maersche_pruefliste, club_marsch_pruefen, club_marsch_bearbeiten,
 *   club_rueckmeldungen (Art `termin`), club_rueckmeldung_erledigt.
 * Alle prüfen am Server, ob man Admin ist.
 *
 * Titel, Notizen und Rückmeldungen kommen von Mitgliedern: nur per textContent, nie als HTML.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

type Marsch = {
  id: string;
  title: string;
  start_date: string;
  city: string | null;
  region: string | null;
  organizer: string | null;
  format: string | null;
  distances_km: number[] | null;
  time_limit_hours: number | null;
  event_url: string | null;
  note: string | null;
  created_at?: string;
  von?: string | null;
};

type Korrektur = {
  id: string;
  text: string;
  name: string;
  created_at: string;
  erledigt_am: string | null;
  kontext: { marsch_id?: string; marsch?: string } | null;
};

const FORMATE: { wert: string; name: string }[] = [
  { wert: 'marsch', name: 'Marsch' },
  { wert: 'marathon', name: 'Marathon' },
  { wert: '24h', name: '24 h' },
  { wert: 'nachtmarsch', name: 'Nachts' },
  { wert: 'wanderung', name: 'Wanderung' },
  { wert: 'etappen', name: 'Etappen' },
  { wert: 'backyard', name: 'Backyard' },
];
const OHNE_VERANSTALTER = 'Eigener Termin';
const SPALTEN = 'id,title,start_date,city,region,organizer,format,distances_km,time_limit_hours,event_url,note';

const datumFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const wannFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const zahl = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

function knoten<K extends keyof HTMLElementTagNameMap>(tag: K, klasse?: string, text?: string) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
}

function knopf(text: string, klasse: string, tun: () => void | Promise<void>) {
  const b = knoten('button', klasse, text);
  b.type = 'button';
  b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      await tun();
    } finally {
      b.disabled = false;
    }
  });
  return b;
}

/** "30 / 50 / 100" oder "30, 50, 100" – wie streckenLesen in der App. */
function streckenLesen(text: string): number[] {
  return text
    .split(/[^0-9.,]+/)
    .map((t) => Number(t.replace(',', '.')))
    .filter((n) => Number.isFinite(n) && n > 0);
}

function zeile(m: Marsch) {
  const teile = [datumFmt.format(new Date(`${m.start_date}T00:00:00Z`))];
  if (m.city) teile.push(m.city);
  if (m.region) teile.push(m.region);
  if (m.distances_km?.length) teile.push(`${m.distances_km.map((d) => zahl.format(d)).join(' / ')} km`);
  if (m.organizer && m.organizer !== OHNE_VERANSTALTER) teile.push(m.organizer);
  return teile.join(' · ');
}

function sichererLink(url: string | null) {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
}

export function initMaersche(root: HTMLElement, supabase: SupabaseClient, zaehler: (n: number) => void) {
  const liste = root.querySelector<HTMLElement>('[data-mr-liste]')!;
  const korrekturen = root.querySelector<HTMLElement>('[data-mr-korrekturen]')!;
  const meldung = root.querySelector<HTMLElement>('[data-mr-meldung]')!;
  let pruef: Marsch[] = [];
  let korr: Korrektur[] = [];
  let offen: string | null = null; // id des Termins, dessen Formular offen ist

  function fehler(text: string) {
    meldung.textContent = text;
  }

  async function laden() {
    meldung.textContent = '';
    const [p, r] = await Promise.all([
      supabase.rpc('club_maersche_pruefliste'),
      supabase.rpc('club_rueckmeldungen', { p_alle: false }),
    ]);
    if (p.error) fehler(`Prüfliste: ${p.error.message}`);
    if (r.error) fehler(`Korrekturen: ${r.error.message}`);
    pruef = (p.data as Marsch[] | null) ?? [];
    korr = (((r.data as (Korrektur & { art: string })[] | null) ?? []).filter((x) => x.art === 'termin' && !x.erledigt_am));
    zaehler(pruef.length + korr.length);
    zeichnen();
  }

  /* ---------- Formular wie MarschBearbeiten ---------- */
  function formular(m: Marsch, fertig: () => void) {
    const f = knoten('form', 'mr-form');
    const feld = (name: string, wert: string, art = 'text', extra?: (i: HTMLInputElement) => void) => {
      const l = knoten('label', 'mr-feld');
      l.append(knoten('span', 'etikett', name));
      const i = knoten('input');
      i.type = art;
      i.value = wert;
      extra?.(i);
      l.append(i);
      f.append(l);
      return i;
    };
    const titel = feld('Name', m.title, 'text', (i) => (i.required = true));
    const datum = feld('Tag', m.start_date, 'date', (i) => (i.required = true));
    const ort = feld('Ort', m.city ?? '');
    const region = feld('Region', m.region ?? '');
    const veranstalter = feld('Veranstalter', m.organizer === OHNE_VERANSTALTER ? '' : m.organizer ?? '');

    const fl = knoten('div', 'mr-feld mr-feld--format');
    fl.append(knoten('span', 'etikett', 'Format'));
    const formate = knoten('div', 'mr-formate');
    let format = m.format ?? 'marsch';
    for (const fo of FORMATE) {
      const b = knoten('button', '', fo.name);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(fo.wert === format));
      b.addEventListener('click', () => {
        format = fo.wert;
        formate.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      });
      formate.append(b);
    }
    fl.append(formate);
    f.append(fl);

    const strecken = feld('Strecken (km)', (m.distances_km ?? []).map((d) => zahl.format(d)).join(' / '), 'text', (i) => (i.placeholder = '30 / 50 / 100'));
    const zeitlimit = feld('Zeitlimit (Std.)', m.time_limit_hours ? zahl.format(m.time_limit_hours) : '', 'text', (i) => (i.inputMode = 'decimal'));
    const link = feld('Link', m.event_url ?? '', 'url', (i) => (i.placeholder = 'https://…'));
    const nl = knoten('label', 'mr-feld mr-feld--breit');
    nl.append(knoten('span', 'etikett', 'Notiz'));
    const notiz = knoten('textarea');
    notiz.rows = 3;
    notiz.value = m.note ?? '';
    nl.append(notiz);
    f.append(nl);

    const fuss = knoten('div', 'mr-knoepfe');
    const speichern = knoten('button', 'knopf', 'Speichern');
    speichern.type = 'submit';
    fuss.append(speichern, knopf('Abbrechen', 'knopf knopf--leise', fertig));
    f.append(fuss);

    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (titel.value.trim().length < 3) return fehler('Der Name braucht mindestens 3 Zeichen.');
      const zl = Number(zeitlimit.value.replace(',', '.'));
      speichern.disabled = true;
      const { error } = await supabase.rpc('club_marsch_bearbeiten', {
        p_id: m.id,
        p_titel: titel.value.trim(),
        p_datum: datum.value,
        p_ort: ort.value.trim(),
        p_region: region.value.trim(),
        p_veranstalter: veranstalter.value.trim() || OHNE_VERANSTALTER,
        p_format: format,
        p_strecken: streckenLesen(strecken.value),
        p_zeitlimit: Number.isFinite(zl) && zl > 0 ? zl : -1,
        p_link: link.value.trim(),
        p_notiz: notiz.value.trim(),
      });
      speichern.disabled = false;
      if (error) return fehler(`Speichern ging nicht: ${error.message}`);
      meldung.textContent = '';
      offen = null;
      await laden();
    });
    return f;
  }

  /* ---------- Prüfliste ---------- */
  function karte(m: Marsch) {
    const k = knoten('article', 'mr-karte');
    if (offen === m.id) {
      k.append(knoten('p', 'etikett mr-etikett', 'Bearbeiten'), formular(m, () => { offen = null; zeichnen(); }));
      return k;
    }
    k.append(knoten('h3', 'mr-titel', m.title));
    const z = knoten('p', 'mr-zeile', zeile(m));
    if (m.von) z.append(knoten('span', 'mr-von', ` · von ${m.von}`));
    k.append(z);
    if (m.note) k.append(knoten('p', 'mr-notiz', m.note));
    const url = sichererLink(m.event_url);
    if (url) {
      const a = knoten('a', 'mr-link', m.event_url!);
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      k.append(a);
    }
    const kn = knoten('div', 'mr-knoepfe');
    kn.append(
      knopf('Bearbeiten', 'knopf knopf--leise', () => { offen = m.id; zeichnen(); }),
      knopf('In den Kalender', 'knopf', async () => {
        const { error } = await supabase.rpc('club_marsch_pruefen', { p_id: m.id, p_uebernehmen: true });
        if (error) return fehler(error.message);
        await laden();
      }),
      knopf('Privat lassen', 'knopf knopf--leise', async () => {
        const { error } = await supabase.rpc('club_marsch_pruefen', { p_id: m.id, p_uebernehmen: false });
        if (error) return fehler(error.message);
        await laden();
      }),
    );
    k.append(kn);
    return k;
  }

  /* ---------- Korrekturen (Rückmeldungen der Art termin) ---------- */
  const marschCache = new Map<string, Marsch | null>();
  async function marschHolen(id: string) {
    if (marschCache.has(id)) return marschCache.get(id)!;
    const { data } = await supabase.from('marches').select(SPALTEN).eq('id', id).maybeSingle();
    marschCache.set(id, (data as Marsch | null) ?? null);
    return (data as Marsch | null) ?? null;
  }

  function korrekturKarte(r: Korrektur) {
    const k = knoten('article', 'mr-karte');
    const mid = r.kontext?.marsch_id ?? '';
    if (offen === `k:${r.id}`) {
      const m = marschCache.get(mid);
      k.append(knoten('p', 'etikett mr-etikett', r.kontext?.marsch ?? 'Termin'));
      k.append(knoten('p', 'mr-vorschlag', r.text));
      if (m) k.append(formular(m, () => { offen = null; zeichnen(); }));
      else k.append(knoten('p', 'mr-notiz', 'Diesen Termin gibt es nicht mehr im Kalender.'));
      return k;
    }
    k.append(knoten('p', 'etikett mr-etikett', `${r.name} · ${wannFmt.format(new Date(r.created_at))}`));
    k.append(knoten('h3', 'mr-titel', r.kontext?.marsch ?? 'Termin'));
    k.append(knoten('p', 'mr-vorschlag', r.text));
    const kn = knoten('div', 'mr-knoepfe');
    kn.append(
      knopf('Bearbeiten', 'knopf knopf--leise', async () => {
        await marschHolen(mid);
        offen = `k:${r.id}`;
        zeichnen();
      }),
      knopf('Erledigt', 'knopf', async () => {
        const { error } = await supabase.rpc('club_rueckmeldung_erledigt', { p_id: r.id, p_erledigt: true });
        if (error) return fehler(error.message);
        await laden();
      }),
    );
    k.append(kn);
    return k;
  }

  function zeichnen() {
    korrekturen.replaceChildren();
    const kKopf = root.querySelector<HTMLElement>('[data-mr-korr-kopf]')!;
    kKopf.hidden = korr.length === 0;
    korrekturen.hidden = korr.length === 0;
    for (const r of korr) korrekturen.append(korrekturKarte(r));

    liste.replaceChildren();
    root.querySelector('[data-mr-anzahl]')!.textContent = pruef.length ? `· ${pruef.length}` : '';
    if (!pruef.length) liste.append(knoten('p', 'mr-leer', 'Gerade nichts zu prüfen.'));
    for (const m of pruef) liste.append(karte(m));
  }

  let geladen = false;
  return {
    async sichtbar(an: boolean) {
      if (an) await laden();
      else if (!geladen) await laden();
      geladen = true;
    },
  };
}
