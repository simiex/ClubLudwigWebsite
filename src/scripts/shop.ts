/**
 * Shop im Browser: Warenkorb (localStorage, nur ein Merker fürs Gerät), Auswahl
 * auf der Produktseite, Weg zur Stripe-Kasse, Widerrufsfunktion.
 *
 * Der Katalog kommt aus der Seite (#shop-katalog, gebaut aus src/data/shop.json).
 * Preise zeigt der Browser nur an – an der Kasse rechnet die Edge Function
 * `shop` (Weg kasse) selbst aus derselben Datei.
 *
 * Alles, was aus dem Katalog oder dem Speicher kommt, nur per textContent.
 */
import {
  KASSE_URL,
  KORB_SCHLUESSEL,
  WIDERRUF_URL,
  ZAEHLER_SCHLUESSEL,
  ZAEHLER_URL,
  bilderFuer,
  euro,
  istAusverkauft,
  preisFuer,
  varianteText,
  versandAus,
  wahlGueltig,
  type Katalog,
  type Produkt,
  type Wahl,
} from '../lib/shop-rechnen';
import { pulsStarten } from './shop-puls';

type Posten = { id: string; wahl: Wahl; menge: number };
type BrowserKatalog = Pick<Katalog, 'steuer' | 'lieferzeit' | 'versand' | 'produkte'>;

const MAX_MENGE = 10;
const MAX_POSTEN = 20;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, klasse?: string, text?: string) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
}

const gleich = (a: Wahl, b: Wahl) => {
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
};

export function initShop() {
  const quelle = document.getElementById('shop-katalog');
  if (!quelle) return;
  let k: BrowserKatalog;
  try {
    k = JSON.parse(quelle.textContent || '{}');
  } catch {
    return;
  }
  const nachId = new Map(k.produkte.map((p) => [p.id, p]));

  /* ---------- Stiller Zähler (Simon, 13.12.2026) ----------
     Je Tag, Seite und Quelle: Aufrufe (einmal je Sitzung und Seite), in den Warenkorb, Zur Kasse.
     Nur Zahlen – keine Person, kein Cookie, nichts im Gerät außer dem Sitzungsmerker. */
  const quelleBestimmen = (): 'insta' | 'app' | 'sonst' => {
    try {
      const gemerkt = sessionStorage.getItem('shop.quelle');
      if (gemerkt === 'insta' || gemerkt === 'app' || gemerkt === 'sonst') return gemerkt;
    } catch { /* egal */ }
    const von = new URLSearchParams(location.search).get('von');
    const q = von === 'app' ? 'app'
      : /instagram/i.test(navigator.userAgent) || /instagram\.com/i.test(document.referrer) || von === 'insta' ? 'insta' : 'sonst';
    try { sessionStorage.setItem('shop.quelle', q); } catch { /* egal */ }
    return q;
  };
  const herkunft = quelleBestimmen();
  const zaehlen = (seiteId: string, art: 'aufruf' | 'korb' | 'kasse') => {
    if (navigator.webdriver || location.hostname === 'localhost') return;
    try {
      fetch(ZAEHLER_URL, {
        method: 'POST', keepalive: true,
        headers: { apikey: ZAEHLER_SCHLUESSEL, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_seite: seiteId, p_art: art, p_quelle: herkunft }),
      }).catch(() => {});
    } catch { /* egal */ }
  };
  {
    const id = document.querySelector<HTMLElement>('[data-produkt]')?.dataset.produkt
      ?? (/^\/shop\/?$/.test(location.pathname) ? 'uebersicht' : null);
    if (id) {
      try {
        const merker = `shop.gezaehlt.${id}`;
        if (!sessionStorage.getItem(merker)) { sessionStorage.setItem(merker, '1'); zaehlen(id, 'aufruf'); }
      } catch { zaehlen(id, 'aufruf'); }
    }
  }

  /* ---------- Speicher ---------- */
  function lesen(): Posten[] {
    try {
      const roh = JSON.parse(localStorage.getItem(KORB_SCHLUESSEL) || '[]');
      if (!Array.isArray(roh)) return [];
      // Nur, was es noch gibt und so noch kaufbar ist.
      return roh
        .filter((x): x is Posten => {
          const p = x && nachId.get(x.id);
          return !!p && typeof x.wahl === 'object' && wahlGueltig(p, x.wahl) && !istAusverkauft(p, x.wahl);
        })
        .map((x) => ({ id: x.id, wahl: x.wahl, menge: Math.min(MAX_MENGE, Math.max(1, Math.floor(Number(x.menge) || 1))) }))
        .slice(0, MAX_POSTEN);
    } catch {
      return [];
    }
  }
  function schreiben(liste: Posten[]) {
    korb = liste;
    try {
      localStorage.setItem(KORB_SCHLUESSEL, JSON.stringify(liste));
    } catch {
      /* privates Fenster: dann nur für diese Seite */
    }
    zeichnen();
    puls.aenderung();
  }
  let korb = lesen();
  // Live-Ansicht in /intern (src/scripts/shop-puls.ts): Seite, Stücke und Wert im Warenkorb.
  const puls = pulsStarten(() => ({
    stueck: korb.reduce((s, x) => s + x.menge, 0),
    cent: korb.reduce((s, x) => s + preisFuer(nachId.get(x.id)!, x.wahl) * x.menge, 0),
  }));

  /* ---------- Schublade ---------- */
  const schublade = document.querySelector<HTMLElement>('[data-korb]');
  const liste = document.querySelector<HTMLElement>('[data-korb-liste]');
  const zahl = document.querySelector<HTMLElement>('[data-korb-zahl]');
  const knopfKopf = document.querySelector<HTMLElement>('[data-korb-auf]');
  let zuletzt: HTMLElement | null = null;

  function setText(sel: string, text: string) {
    const e = document.querySelector<HTMLElement>(sel);
    if (e) e.textContent = text;
  }

  function zeichnen() {
    const anzahl = korb.reduce((s, x) => s + x.menge, 0);
    if (zahl) {
      zahl.hidden = anzahl === 0;
      zahl.textContent = String(anzahl);
    }
    knopfKopf?.setAttribute('aria-label', anzahl ? `Warenkorb öffnen, ${anzahl} Stück` : 'Warenkorb öffnen');
    if (!liste) return;

    liste.replaceChildren();
    let zwischen = 0;
    korb.forEach((x, i) => {
      const p = nachId.get(x.id)!;
      const einzel = preisFuer(p, x.wahl);
      zwischen += einzel * x.menge;

      const li = el('li');
      const a = el('a');
      a.href = `/shop/${p.id}/`;
      const bild = bilderFuer(p, x.wahl)[0];
      if (bild) {
        const img = el('img', 'kp-bild');
        img.src = bild;
        img.alt = '';
        img.loading = 'lazy';
        a.append(img);
      } else a.append(el('span', 'kp-bild'));
      li.append(a);

      const mitte = el('div');
      const name = el('p', 'kp-name');
      const na = el('a', undefined, p.name);
      na.href = `/shop/${p.id}/`;
      name.append(na);
      mitte.append(name, el('p', 'kp-variante', varianteText(p, x.wahl) || ' '));
      mitte.append(mengenRegler(x.menge, (m) => {
        const neu = korb.slice();
        neu[i] = { ...x, menge: m };
        schreiben(neu);
      }, `${p.name} ${varianteText(p, x.wahl)}`));
      li.append(mitte);

      const rechts = el('div');
      rechts.append(el('p', 'kp-preis', euro(einzel * x.menge)));
      const weg = el('button', 'kp-weg', 'Entfernen');
      weg.type = 'button';
      weg.addEventListener('click', () => schreiben(korb.filter((_, j) => j !== i)));
      rechts.append(weg);
      li.append(rechts);
      liste.append(li);
    });

    const leer = korb.length === 0;
    document.querySelector<HTMLElement>('[data-korb-leer]')!.hidden = !leer;
    liste.hidden = leer;
    document.querySelector<HTMLElement>('[data-korb-fuss]')!.hidden = leer;

    const versand = versandAus(k.versand, zwischen);
    setText('[data-korb-zwischen]', euro(zwischen));
    setText('[data-korb-versand]', versand === 0 ? 'kostenlos' : euro(versand));
    setText('[data-korb-gesamt]', euro(zwischen + versand));

    const frei = document.querySelector<HTMLElement>('[data-korb-frei]');
    const freiAb = k.versand.frei_ab;
    if (frei && freiAb != null) {
      const fehlt = Math.max(0, freiAb - zwischen);
      frei.classList.toggle('voll', fehlt === 0);
      setText('[data-korb-frei-text]', fehlt === 0 ? 'Versand geht auf uns' : `Noch ${euro(fehlt)} bis versandfrei`);
      const balken = document.querySelector<HTMLElement>('[data-korb-frei-balken]');
      if (balken) balken.style.width = `${Math.min(100, (zwischen / freiAb) * 100)}%`;
    }
  }

  function auf() {
    if (!schublade) return;
    zuletzt = document.activeElement as HTMLElement | null;
    schublade.hidden = false;
    document.documentElement.style.overflow = 'hidden';
    requestAnimationFrame(() => {
      schublade.classList.add('offen');
      schublade.querySelector<HTMLElement>('.korb__zu')?.focus();
    });
  }
  function zu() {
    if (!schublade || schublade.hidden) return;
    schublade.classList.remove('offen');
    document.documentElement.style.overflow = '';
    const fertig = () => {
      if (!schublade.classList.contains('offen')) schublade.hidden = true;
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) fertig();
    else setTimeout(fertig, 320);
    zuletzt?.focus?.();
  }
  document.querySelectorAll('[data-korb-auf]').forEach((b) => b.addEventListener('click', auf));
  document.querySelectorAll('[data-korb-zu]').forEach((b) => b.addEventListener('click', zu));
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') zu();
  });
  // Ein anderer Tab hat den Korb geändert.
  addEventListener('storage', (ev) => {
    if (ev.key === KORB_SCHLUESSEL) {
      korb = lesen();
      zeichnen();
      puls.aenderung();
    }
  });

  /* ---------- Zur Kasse ---------- */
  const kasse = document.querySelector<HTMLButtonElement>('[data-kasse]');
  kasse?.addEventListener('click', async () => {
    const meldung = document.querySelector<HTMLElement>('[data-korb-meldung]')!;
    meldung.textContent = '';
    if (korb.length === 0) return;
    zaehlen('uebersicht', 'kasse');
    kasse.disabled = true;
    const text = kasse.querySelector('span');
    const vorher = text?.textContent;
    if (text) text.textContent = 'Kasse öffnet …';
    try {
      const res = await fetch(KASSE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ artikel: korb }),
      });
      const daten = await res.json().catch(() => ({}));
      if (res.ok && typeof daten.url === 'string' && daten.url.startsWith('https://checkout.stripe.com/')) {
        puls.kasse();
        location.assign(daten.url);
        return;
      }
      meldung.textContent = daten.fehler || 'Die Kasse ist gerade nicht erreichbar. Versuch es gleich noch einmal.';
    } catch {
      meldung.textContent = 'Keine Verbindung. Versuch es gleich noch einmal.';
    }
    kasse.disabled = false;
    if (text && vorher) text.textContent = vorher;
  });
  // Zurück aus der Kasse (Zurück-Taste): Knopf wieder frei.
  addEventListener('pageshow', () => {
    if (kasse) kasse.disabled = false;
    const text = kasse?.querySelector('span');
    if (text) text.textContent = 'Zur Kasse';
  });

  /* ---------- Hinweis unten ---------- */
  const toast = document.querySelector<HTMLElement>('[data-shop-toast]');
  let toastZeit = 0;
  function hinweis(text: string) {
    if (!toast) return;
    toast.replaceChildren(document.createTextNode(text));
    const b = el('button', undefined, 'Warenkorb');
    b.type = 'button';
    b.addEventListener('click', auf);
    toast.append(b);
    toast.hidden = false;
    requestAnimationFrame(() => toast.classList.add('da'));
    clearTimeout(toastZeit);
    toastZeit = window.setTimeout(() => {
      toast.classList.remove('da');
      setTimeout(() => (toast.hidden = true), 220);
    }, 3200);
  }

  /* ---------- Produktseite ---------- */
  const seite = document.querySelector<HTMLElement>('[data-produkt]');
  const produkt = seite ? nachId.get(seite.dataset.produkt!) : undefined;
  if (seite && produkt) produktSeite(seite, produkt);

  function produktSeite(wurzel: HTMLElement, p: Produkt) {
    const wahl: Wahl = {};
    let menge = 1;
    // Vorauswahl: eine Option mit nur einem Wert ist gewählt; Farbe steht auf der ersten.
    for (const o of p.optionen ?? []) {
      if (o.werte.length === 1 || o.muster) wahl[o.name] = o.werte[0];
    }
    const hinweisZeile = wurzel.querySelector<HTMLElement>('[data-pd-hinweis]');
    const knopf = wurzel.querySelector<HTMLButtonElement>('[data-in-korb]');
    const grossBild = wurzel.querySelector<HTMLImageElement>('[data-bild-gross]');
    const daumen = wurzel.querySelector<HTMLElement>('[data-daumen]');

    function bilderSetzen() {
      const bilder = bilderFuer(p, wahl);
      if (!grossBild || !daumen || bilder.length === 0) return;
      const jetzt = grossBild.getAttribute('src');
      if (!bilder.includes(jetzt || '')) grossBild.src = bilder[0];
      daumen.replaceChildren();
      if (bilder.length < 2) return;
      bilder.forEach((src, i) => {
        const b = el('button', 'pd-daumen');
        b.type = 'button';
        b.setAttribute('aria-label', `Bild ${i + 1} von ${bilder.length}`);
        b.setAttribute('aria-pressed', String(src === grossBild.getAttribute('src')));
        const img = el('img');
        img.src = src;
        img.alt = '';
        img.loading = 'lazy';
        b.append(img);
        b.addEventListener('click', () => {
          grossBild.src = src;
          daumen.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        });
        daumen.append(b);
      });
    }

    function aktualisieren() {
      wurzel.querySelectorAll<HTMLButtonElement>('[data-option]').forEach((b) => {
        const name = b.dataset.option!;
        const wert = b.dataset.wert!;
        b.setAttribute('aria-pressed', String(wahl[name] === wert));
        // Ausverkauft, wenn dieser Wert mit dem Rest der Wahl nicht geht.
        const probe = { ...wahl, [name]: wert };
        const voll = wahlGueltig(p, probe);
        b.classList.toggle('aus', voll ? istAusverkauft(p, probe) : (p.ausverkauft ?? []).includes(wert));
      });
      wurzel.querySelectorAll<HTMLElement>('[data-gewaehlt]').forEach((s) => {
        s.textContent = wahl[s.dataset.gewaehlt!] ?? '';
      });
      const preis = wurzel.querySelector<HTMLElement>('[data-preis]');
      if (preis) preis.textContent = euro(preisFuer(p, wahl));
      const fehlt = (p.optionen ?? []).find((o) => !wahl[o.name]);
      const aus = !fehlt && istAusverkauft(p, wahl);
      if (knopf) {
        knopf.disabled = aus;
        const t = knopf.querySelector('span');
        if (t) t.textContent = aus ? 'Gerade ausverkauft' : 'In den Warenkorb';
      }
      if (hinweisZeile && hinweisZeile.dataset.art !== 'fehlt') hinweisZeile.textContent = '';
      bilderSetzen();
    }

    wurzel.querySelectorAll<HTMLButtonElement>('[data-option]').forEach((b) =>
      b.addEventListener('click', () => {
        wahl[b.dataset.option!] = b.dataset.wert!;
        if (hinweisZeile) {
          hinweisZeile.textContent = '';
          delete hinweisZeile.dataset.art;
        }
        aktualisieren();
      }),
    );

    const regler = wurzel.querySelector<HTMLElement>('[data-menge]');
    regler?.replaceWith(mengenRegler(menge, (m) => (menge = m), p.name, true));

    knopf?.addEventListener('click', () => {
      const fehlt = (p.optionen ?? []).find((o) => !wahl[o.name]);
      if (fehlt) {
        if (hinweisZeile) {
          hinweisZeile.textContent = `Wähl noch ${fehlt.name === 'Größe' ? 'deine Größe' : `die ${fehlt.name}`}.`;
          hinweisZeile.dataset.art = 'fehlt';
        }
        wurzel.querySelector<HTMLElement>(`[data-option="${CSS.escape(fehlt.name)}"]`)?.focus();
        return;
      }
      if (!wahlGueltig(p, wahl) || istAusverkauft(p, wahl)) return;
      zaehlen(p.id, 'korb');
      const neu = korb.slice();
      const da = neu.findIndex((x) => x.id === p.id && gleich(x.wahl, wahl));
      if (da >= 0) neu[da] = { ...neu[da], menge: Math.min(MAX_MENGE, neu[da].menge + menge) };
      else if (neu.length < MAX_POSTEN) neu.push({ id: p.id, wahl: { ...wahl }, menge });
      schreiben(neu);
      knopfKopf?.classList.remove('hupf');
      void knopfKopf?.offsetWidth;
      knopfKopf?.classList.add('hupf');
      hinweis(`${p.name}${varianteText(p, wahl) ? ` · ${varianteText(p, wahl)}` : ''} liegt im Warenkorb.`);
    });

    aktualisieren();
  }

  /* ---------- Danke-Seite: Korb leeren ---------- */
  if (document.querySelector('[data-danke]') && new URLSearchParams(location.search).get('b')) schreiben([]);

  /* ---------- Widerrufsfunktion ---------- */
  const form = document.querySelector<HTMLFormElement>('[data-widerruf-form]');
  if (form) widerrufForm(form);

  zeichnen();
}

function mengenRegler(start: number, neu: (m: number) => void, wofuer: string, gross = false) {
  let m = start;
  const box = el('div', gross ? 'menge menge--gross' : 'menge');
  const minus = el('button', undefined, '−');
  const plus = el('button', undefined, '+');
  const wert = el('span', 'menge__wert', String(m));
  minus.type = plus.type = 'button';
  minus.setAttribute('aria-label', `Weniger: ${wofuer}`);
  plus.setAttribute('aria-label', `Mehr: ${wofuer}`);
  wert.setAttribute('aria-live', 'polite');
  const setzen = (n: number) => {
    m = Math.min(MAX_MENGE, Math.max(1, n));
    wert.textContent = String(m);
    minus.disabled = m <= 1;
    plus.disabled = m >= MAX_MENGE;
    neu(m);
  };
  minus.disabled = m <= 1;
  plus.disabled = m >= MAX_MENGE;
  minus.addEventListener('click', () => setzen(m - 1));
  plus.addEventListener('click', () => setzen(m + 1));
  box.append(minus, wert, plus);
  return box;
}

function widerrufForm(form: HTMLFormElement) {
  const meldung = form.querySelector<HTMLElement>('[data-widerruf-meldung]')!;
  const fertig = document.querySelector<HTMLElement>('[data-widerruf-fertig]');
  const teile = form.querySelector<HTMLElement>('[data-widerruf-teile]');
  form.querySelectorAll<HTMLInputElement>('input[name="umfang"]').forEach((r) =>
    r.addEventListener('change', () => {
      if (teile) teile.hidden = form.umfang.value !== 'teil';
    }),
  );
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    meldung.textContent = '';
    const f = new FormData(form);
    const knopf = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    knopf.disabled = true;
    try {
      const res = await fetch(WIDERRUF_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: String(f.get('name') || ''),
          email: String(f.get('email') || ''),
          nummer: String(f.get('nummer') || ''),
          umfang: String(f.get('umfang') || 'alles'),
          artikel: String(f.get('artikel') || ''),
          nachricht: String(f.get('nachricht') || ''),
        }),
      });
      const daten = await res.json().catch(() => ({}));
      if (!res.ok) {
        meldung.textContent = daten.fehler || 'Das hat nicht geklappt. Schreib uns sonst einfach eine Mail.';
        knopf.disabled = false;
        return;
      }
      form.hidden = true;
      if (fertig) {
        fertig.hidden = false;
        const zeit = fertig.querySelector<HTMLElement>('[data-widerruf-zeit]');
        if (zeit && daten.eingang) {
          zeit.textContent = new Date(daten.eingang).toLocaleString('de-DE', {
            dateStyle: 'long',
            timeStyle: 'short',
            timeZone: 'Europe/Berlin',
          });
        }
        const mail = fertig.querySelector<HTMLElement>('[data-widerruf-mail]');
        if (mail && daten.mail === false) {
          mail.textContent = 'Die Bestätigungsmail kam gerade nicht raus – mach am besten ein Bildschirmfoto dieser Seite, wir schicken sie nach.';
        }
        fertig.focus();
      }
    } catch {
      meldung.textContent = 'Keine Verbindung. Versuch es gleich noch einmal.';
      knopf.disabled = false;
    }
  });
}
