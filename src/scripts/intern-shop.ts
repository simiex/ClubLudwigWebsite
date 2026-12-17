/**
 * Shop im internen Bereich (/intern/#shop, Simon 13.12.2026): bezahlte Bestellungen in
 * Tapstitch aufgeben, als versendet markieren (Versandmail mit Sendungsnummer), Widerrufe
 * abhaken. Tapstitch hat keine Schnittstelle – darum hier alles zum Kopieren.
 *
 * Lesen und Speichern über club_shop_bestellungen / club_shop_bestellung_setzen /
 * club_shop_widerruf_erledigt (prüfen am Server, ob man Admin ist). Erledigtes legt man mit
 * „Weglegen“ aus der Liste (club_shop_bestellung_weglegen, Simon 17.12.2026), „auch weggelegte“
 * holt es zurück. Mails schickt die
 * Edge Function `shop` (Weg intern) – nie der Browser.
 *
 * Namen, Adressen und Nachrichten kommen von Kundschaft: nur per textContent, nie als HTML.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { euro, INTERN_URL } from '../lib/shop-rechnen';

type Adresse = { name?: string | null; line1?: string | null; line2?: string | null; postal_code?: string | null; city?: string | null; state?: string | null; country?: string | null };
type Posten = { name: string; variante?: string | null; id?: string | null; tapstitch?: string | null; menge: number; einzel_cent: number; summe_cent: number };
type Status = 'wartet' | 'bezahlt' | 'fehlgeschlagen' | 'bestellt' | 'versendet' | 'erstattet' | 'storniert';

type Bestellung = {
  id: string;
  nummer: string;
  payment_intent: string | null;
  livemode: boolean;
  status: Status;
  email: string | null;
  name: string | null;
  telefon: string | null;
  adresse: Adresse | null;
  artikel: Posten[];
  zwischensumme_cent: number | null;
  versand_cent: number | null;
  rabatt_cent: number | null;
  summe_cent: number | null;
  tapstitch: string | null;
  sendung: string | null;
  notiz: string | null;
  mail_at: string | null;
  versand_mail_at: string | null;
  created_at: string;
  bezahlt_at: string | null;
  weggelegt_at?: string | null;
};

type Widerruf = {
  id: string;
  eingang: string;
  name: string;
  email: string;
  nummer: string;
  bestellnummer: string | null;
  email_passt: boolean | null;
  umfang: 'alles' | 'teil';
  artikel: string | null;
  nachricht: string | null;
  erledigt_at: string | null;
};

const STATUS: Record<Status, string> = {
  wartet: 'Zahlung läuft',
  bezahlt: 'Bezahlt – aufgeben',
  fehlgeschlagen: 'Zahlung fehlgeschlagen',
  bestellt: 'In Tapstitch',
  versendet: 'Versendet',
  erstattet: 'Erstattet',
  storniert: 'Storniert',
};

const wannFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const regionen = new Intl.DisplayNames(['de'], { type: 'region' });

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

/** Kleiner Knopf, der einen Text kopiert und kurz „Kopiert“ sagt. */
function kopierKnopf(text: string, beschriftung = 'Kopieren') {
  const b = knoten('button', 'sh-kopier', beschriftung);
  b.type = 'button';
  b.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      b.textContent = 'Kopiert ✓';
    } catch {
      b.textContent = 'Geht nicht';
    }
    setTimeout(() => (b.textContent = beschriftung), 1400);
  });
  return b;
}

function adresseZeilen(a: Adresse | null): string[] {
  if (!a) return [];
  return [a.name, a.line1, a.line2, [a.postal_code, a.city].filter(Boolean).join(' '), a.state, a.country ? `${regionen.of(a.country) ?? a.country} (${a.country})` : null]
    .filter((x): x is string => !!x && x.trim() !== '');
}

const postenText = (p: Posten) => `${p.menge} × ${p.name}${p.variante ? ` · ${p.variante}` : ''}`;

export function initShop(root: HTMLElement, supabase: SupabaseClient, zaehler: (n: number) => void) {
  const liste = root.querySelector<HTMLElement>('[data-sh-liste]')!;
  const widerrufe = root.querySelector<HTMLElement>('[data-sh-widerrufe]')!;
  const meldung = root.querySelector<HTMLElement>('[data-sh-meldung]')!;
  const alleKnopf = root.querySelector<HTMLInputElement>('[data-sh-alle]')!;
  const alleText = root.querySelector<HTMLElement>('[data-sh-alle-text]');
  let bestellungen: Bestellung[] = [];
  let wr: Widerruf[] = [];

  function fehler(text: string) {
    meldung.textContent = text;
  }

  async function laden() {
    meldung.textContent = '';
    const { data, error } = await supabase.rpc('club_shop_bestellungen', { p_alle: alleKnopf.checked });
    if (error) return fehler(`Shop: ${error.message}`);
    const d = data as { bestellungen: Bestellung[]; widerrufe: Widerruf[]; offen: number; weggelegt?: number };
    bestellungen = d.bestellungen ?? [];
    wr = d.widerrufe ?? [];
    if (alleText) alleText.textContent = d.weggelegt ? `auch weggelegte (${d.weggelegt})` : 'auch weggelegte';
    zaehler(d.offen ?? 0);
    zeichnen();
  }
  alleKnopf.addEventListener('change', () => void laden());

  /** Über die Edge Function – nur dort gehen Mails raus. */
  async function intern(daten: Record<string, unknown>): Promise<{ bestellung?: Bestellung; mail?: string; fehler?: string }> {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return { fehler: 'Nicht angemeldet.' };
    try {
      const res = await fetch(INTERN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(daten),
      });
      const j = await res.json().catch(() => ({}));
      return res.ok ? j : { fehler: j.fehler ?? `Fehler ${res.status}` };
    } catch {
      return { fehler: 'Keine Verbindung zum Server.' };
    }
  }

  async function setzen(b: Bestellung, felder: { status?: Status; tapstitch?: string; sendung?: string; notiz?: string }) {
    const { error } = await supabase.rpc('club_shop_bestellung_setzen', {
      p_id: b.id,
      p_status: felder.status ?? null,
      p_tapstitch: felder.tapstitch ?? null,
      p_sendung: felder.sendung ?? null,
      p_notiz: felder.notiz ?? null,
    });
    if (error) return fehler(error.message);
    await laden();
  }

  async function weglegen(b: Bestellung, weg: boolean) {
    const { error } = await supabase.rpc('club_shop_bestellung_weglegen', { p_id: b.id, p_weg: weg });
    if (error) return fehler(error.message);
    await laden();
  }

  function karte(b: Bestellung) {
    const k = knoten('article', `sh-karte sh-karte--${b.status}${b.weggelegt_at ? ' sh-karte--weg' : ''}`);

    const kopf = knoten('div', 'sh-kopf');
    kopf.append(knoten('h3', 'sh-nummer', b.nummer));
    kopf.append(knoten('span', `sh-status sh-status--${b.status}`, STATUS[b.status] ?? b.status));
    if (!b.livemode) kopf.append(knoten('span', 'sh-status sh-status--test', 'TEST'));
    if (b.weggelegt_at) kopf.append(knoten('span', 'sh-status sh-status--weg', 'Weggelegt'));
    kopf.append(knoten('span', 'sh-wann', wannFmt.format(new Date(b.bezahlt_at ?? b.created_at))));
    kopf.append(knoten('span', 'sh-summe', euro(b.summe_cent ?? 0)));
    k.append(kopf);

    // Stücke – mit dem Namen bei Tapstitch, falls im Katalog hinterlegt.
    const ul = knoten('ul', 'sh-posten');
    for (const p of b.artikel ?? []) {
      const li = knoten('li');
      li.append(knoten('span', '', postenText(p)));
      if (p.tapstitch) li.append(knoten('span', 'sh-tap', `Tapstitch: ${p.tapstitch}`));
      ul.append(li);
    }
    k.append(ul);
    const summen = [`Waren ${euro(b.zwischensumme_cent ?? 0)}`, `Versand ${b.versand_cent ? euro(b.versand_cent) : 'frei'}`];
    if (b.rabatt_cent) summen.push(`Gutschein −${euro(b.rabatt_cent)}`);
    k.append(knoten('p', 'sh-klein', summen.join(' · ')));

    // Adresse und Kontakt zum Kopieren
    const zeilen = adresseZeilen(b.adresse);
    const box = knoten('div', 'sh-adresse');
    const links = knoten('div');
    links.append(knoten('p', 'etikett sh-etikett', 'Lieferadresse'));
    const pre = knoten('p', 'sh-adr', zeilen.join('\n') || '–');
    links.append(pre);
    const kontakt = knoten('p', 'sh-klein');
    kontakt.textContent = [b.email, b.telefon].filter(Boolean).join(' · ');
    links.append(kontakt);
    box.append(links);
    const kn1 = knoten('div', 'sh-kopierreihe');
    if (zeilen.length) kn1.append(kopierKnopf(zeilen.join('\n'), 'Adresse kopieren'));
    if (b.email) kn1.append(kopierKnopf(b.email, 'E-Mail'));
    if (b.telefon) kn1.append(kopierKnopf(b.telefon, 'Telefon'));
    kn1.append(kopierKnopf((b.artikel ?? []).map((p) => `${postenText(p)}${p.tapstitch ? ` [${p.tapstitch}]` : ''}`).join('\n'), 'Stücke kopieren'));
    box.append(kn1);
    k.append(box);

    // Felder
    const form = knoten('div', 'sh-felder');
    const feld = (name: string, wert: string, platzhalter: string, art: 'input' | 'textarea' = 'input') => {
      const l = knoten('label', 'sh-feld');
      l.append(knoten('span', 'etikett', name));
      const i = knoten(art) as HTMLInputElement | HTMLTextAreaElement;
      i.value = wert;
      i.placeholder = platzhalter;
      if (i instanceof HTMLTextAreaElement) i.rows = 2;
      l.append(i);
      form.append(l);
      return i;
    };
    const tap = feld('Tapstitch-Bestellung', b.tapstitch ?? '', 'z. B. TS123456');
    const send = feld('Sendungsnummer oder Link', b.sendung ?? '', 'Nummer oder https://…');
    const notiz = feld('Notiz', b.notiz ?? '', 'nur für dich', 'textarea');
    k.append(form);

    const mails = [b.mail_at ? 'Bestätigung gesendet ✓' : 'Bestätigung fehlt', b.versand_mail_at ? 'Versandmail gesendet ✓' : null].filter(Boolean);
    if (['bezahlt', 'bestellt', 'versendet'].includes(b.status)) k.append(knoten('p', 'sh-klein', mails.join(' · ')));

    const kn = knoten('div', 'sh-knoepfe');
    if (b.status === 'bezahlt') {
      kn.append(knopf('In Tapstitch aufgegeben', 'knopf', () => setzen(b, { status: 'bestellt', tapstitch: tap.value, notiz: notiz.value })));
    }
    if (b.status === 'bezahlt' || b.status === 'bestellt') {
      kn.append(
        knopf('Versendet – Mail schicken', b.status === 'bestellt' ? 'knopf' : 'knopf knopf--leise', async () => {
          if (!send.value.trim() && !confirm('Ohne Sendungsnummer als versendet markieren?')) return;
          const r = await intern({ aktion: 'setzen', id: b.id, status: 'versendet', tapstitch: tap.value, sendung: send.value, notiz: notiz.value });
          if (r.fehler) return fehler(r.fehler);
          if (r.mail === 'fehler') fehler(`${b.nummer}: versendet gespeichert, aber die Mail kam nicht raus.`);
          await laden();
        }),
      );
    }
    kn.append(knopf('Speichern', 'knopf knopf--leise', () => setzen(b, { tapstitch: tap.value, sendung: send.value, notiz: notiz.value })));
    if (['bezahlt', 'bestellt', 'versendet'].includes(b.status) && b.email) {
      kn.append(
        knopf(b.mail_at ? 'Bestätigung erneut' : 'Bestätigung senden', 'knopf knopf--leise', async () => {
          if (b.mail_at && !confirm(`Bestellbestätigung noch einmal an ${b.email} schicken?`)) return;
          const r = await intern({ aktion: 'bestaetigung', id: b.id });
          if (r.fehler || r.mail === 'fehler') return fehler(r.fehler ?? 'Die Mail kam nicht raus.');
          await laden();
        }),
      );
    }
    if (b.status === 'bezahlt' || b.status === 'bestellt') {
      kn.append(
        knopf('Storniert', 'knopf knopf--leise sh-leise', async () => {
          if (!confirm(`${b.nummer} als storniert markieren? Das Geld erstattest du in Stripe.`)) return;
          await setzen(b, { status: 'storniert', notiz: notiz.value });
        }),
      );
    }
    if (b.payment_intent) {
      const a = knoten('a', 'sh-stripe', 'In Stripe ansehen ↗');
      a.href = `https://dashboard.stripe.com/${b.livemode ? '' : 'test/'}payments/${encodeURIComponent(b.payment_intent)}`;
      a.target = '_blank';
      a.rel = 'noopener';
      kn.append(a);
    }
    // Erledigtes aus der Liste nehmen – bleibt gespeichert, „auch weggelegte“ zeigt es wieder.
    if (b.weggelegt_at) {
      kn.append(knopf('Zurückholen', 'knopf knopf--leise', () => weglegen(b, false)));
    } else {
      kn.append(
        knopf('Weglegen', 'knopf knopf--leise sh-weg', async () => {
          if ((b.status === 'bezahlt' || b.status === 'bestellt') && !confirm(`${b.nummer} ist noch nicht versendet. Trotzdem weglegen?`)) return;
          await weglegen(b, true);
        }),
      );
    }
    k.append(kn);
    return k;
  }

  function widerrufKarte(w: Widerruf) {
    const k = knoten('article', `sh-karte sh-karte--widerruf${w.erledigt_at ? ' sh-karte--erledigt' : ''}`);
    const kopf = knoten('div', 'sh-kopf');
    kopf.append(knoten('h3', 'sh-nummer', w.nummer));
    kopf.append(knoten('span', 'sh-status sh-status--widerruf', w.erledigt_at ? 'Widerruf erledigt' : 'Widerruf'));
    kopf.append(knoten('span', 'sh-wann', wannFmt.format(new Date(w.eingang))));
    k.append(kopf);
    k.append(knoten('p', 'sh-zeile', `${w.name} · ${w.email}`));
    const warn: string[] = [];
    if (!w.bestellnummer) warn.push('Bestellnummer nicht gefunden');
    else if (w.email_passt === false) warn.push('E-Mail passt nicht zur Bestellung');
    if (warn.length) k.append(knoten('p', 'sh-warn', warn.join(' · ')));
    k.append(knoten('p', 'sh-zeile', w.umfang === 'teil' ? `Teilweise: ${w.artikel ?? '–'}` : 'Die ganze Bestellung'));
    if (w.nachricht) k.append(knoten('p', 'sh-nachricht', w.nachricht));
    const kn = knoten('div', 'sh-knoepfe');
    kn.append(
      knopf(w.erledigt_at ? 'Wieder offen' : 'Erledigt', w.erledigt_at ? 'knopf knopf--leise' : 'knopf', async () => {
        const { error } = await supabase.rpc('club_shop_widerruf_erledigt', { p_id: w.id, p_erledigt: !w.erledigt_at });
        if (error) return fehler(error.message);
        await laden();
      }),
      kopierKnopf(w.email, 'E-Mail'),
    );
    k.append(kn);
    return k;
  }

  function zeichnen() {
    widerrufe.replaceChildren();
    const offeneWr = wr.filter((w) => !w.erledigt_at);
    const wKopf = root.querySelector<HTMLElement>('[data-sh-wr-kopf]')!;
    wKopf.hidden = wr.length === 0;
    widerrufe.hidden = wr.length === 0;
    for (const w of [...offeneWr, ...wr.filter((w) => w.erledigt_at)]) widerrufe.append(widerrufKarte(w));

    liste.replaceChildren();
    const offen = bestellungen.filter((b) => b.status === 'bezahlt' && !b.weggelegt_at).length;
    root.querySelector('[data-sh-anzahl]')!.textContent = offen ? `· ${offen} aufzugeben` : '';
    if (!bestellungen.length) liste.append(knoten('p', 'sh-leer', alleKnopf.checked ? 'Noch keine Bestellungen.' : 'Alles erledigt – nichts liegt auf dem Tisch.'));
    // Zuerst, was zu tun ist: bezahlt, dann in Tapstitch, dann der Rest nach Datum, Weggelegtes zuletzt.
    const rang: Record<string, number> = { bezahlt: 0, bestellt: 1, wartet: 2 };
    const sortiert = [...bestellungen].sort(
      (a, b) => Number(!!a.weggelegt_at) - Number(!!b.weggelegt_at) || (rang[a.status] ?? 3) - (rang[b.status] ?? 3) || b.created_at.localeCompare(a.created_at),
    );
    for (const b of sortiert) liste.append(karte(b));
  }

  let geladen = false;
  return {
    async sichtbar(an: boolean) {
      if (an || !geladen) await laden();
      geladen = true;
    },
  };
}
