/**
 * Blog im internen Bereich (/intern/#blog, Simon 21.12.2026): Entwürfe der geplanten Aufgabe
 * „Club Ludwig: Blog schreiben“ ansehen und urteilen – freigeben, überarbeiten (mit Notiz) oder verwerfen.
 *
 * Entwürfe und Erschienenes kommen aus /blog/entwurf/liste.json (src/pages/blog/entwurf/liste.json.ts),
 * die Urteile aus club_blog_urteile_liste / club_blog_urteilen (supabase/migrations/20261221120000_blog_freigabe.sql).
 * Beide prüfen am Server, ob man Admin ist. Umgesetzt wird das Urteil beim nächsten Lauf der Aufgabe.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

type Eintrag = {
  slug: string;
  titel: string;
  kurz: string;
  datum: string;
  rubrik: string;
  suchbegriff: string | null;
  minuten: number;
  pfad: string;
};

type Urteil = {
  slug: string;
  titel: string | null;
  urteil: 'offen' | 'frei' | 'ueberarbeiten' | 'verwerfen';
  notiz: string | null;
  gemeldet_at: string;
  geurteilt_at: string | null;
  erledigt_at: string | null;
};

const wannFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const datumFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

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

const STAND: Record<Urteil['urteil'], string> = {
  offen: 'Wartet auf dich',
  frei: 'Freigegeben – erscheint beim nächsten Lauf',
  ueberarbeiten: 'Wird überarbeitet',
  verwerfen: 'Verworfen – wird beim nächsten Lauf gelöscht',
};

export function initBlog(root: HTMLElement, supabase: SupabaseClient, zaehler: (n: number) => void) {
  const entwuerfeEl = root.querySelector<HTMLElement>('[data-bl-entwuerfe]')!;
  const erschienenEl = root.querySelector<HTMLElement>('[data-bl-erschienen]')!;
  const meldung = root.querySelector<HTMLElement>('[data-bl-meldung]')!;
  const anzahl = root.querySelector<HTMLElement>('[data-bl-anzahl]')!;
  let entwuerfe: Eintrag[] = [];
  let erschienen: Eintrag[] = [];
  let urteile = new Map<string, Urteil>();
  let notizOffen: string | null = null;
  let geladen = false;

  async function laden() {
    meldung.textContent = '';
    try {
      const [liste, u] = await Promise.all([
        fetch('/blog/entwurf/liste.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { entwuerfe: [], erschienen: [] })),
        supabase.rpc('club_blog_urteile_liste'),
      ]);
      entwuerfe = liste.entwuerfe ?? [];
      erschienen = liste.erschienen ?? [];
      if (u.error) meldung.textContent = `Urteile: ${u.error.message}`;
      urteile = new Map(((u.data as Urteil[] | null) ?? []).map((x) => [x.slug, x]));
    } catch (e) {
      meldung.textContent = `Laden: ${(e as Error).message}`;
    }
    zeichnen();
  }

  async function urteilen(slug: string, urteil: 'frei' | 'ueberarbeiten' | 'verwerfen', notiz?: string) {
    const { data, error } = await supabase.rpc('club_blog_urteilen', { p_slug: slug, p_urteil: urteil, p_notiz: notiz ?? null });
    if (error || (data as { fehler?: string } | null)?.fehler) {
      meldung.textContent = error ? error.message : (data as { fehler: string }).fehler === 'notiz' ? 'Schreib kurz, was anders werden soll.' : 'Ging nicht.';
      return;
    }
    notizOffen = null;
    await laden();
  }

  function karte(e: Eintrag) {
    const u = urteile.get(e.slug);
    const stand = u?.urteil ?? 'offen';
    const k = knoten('article', `bl-karte bl-karte--${stand}`);
    const kopf = knoten('p', 'etikett bl-etikett', `${e.rubrik} · ${e.minuten} Min.${e.suchbegriff ? ` · „${e.suchbegriff}“` : ''}`);
    const titel = knoten('h3', 'bl-titel', e.titel);
    const kurz = knoten('p', 'bl-kurz', e.kurz);
    const zeile = knoten('p', 'bl-stand');
    zeile.append(knoten('span', `bl-punkt bl-punkt--${stand}`));
    zeile.append(
      document.createTextNode(
        `${STAND[stand]}${u?.gemeldet_at ? ` · gemeldet ${wannFmt.format(new Date(u.gemeldet_at))}` : ''}${
          u?.geurteilt_at && stand !== 'offen' ? ` · geurteilt ${wannFmt.format(new Date(u.geurteilt_at))}` : ''
        }`,
      ),
    );
    k.append(kopf, titel, kurz, zeile);
    if (u?.notiz && stand === 'ueberarbeiten') k.append(knoten('p', 'bl-notiz', u.notiz));

    const vorschau = knoten('a', 'bl-link', 'Vorschau öffnen ↗');
    vorschau.href = e.pfad;
    vorschau.target = '_blank';
    vorschau.rel = 'noopener';

    const knoepfe = knoten('div', 'bl-knoepfe');
    knoepfe.append(vorschau);
    if (stand !== 'frei') knoepfe.append(knopf('Freigeben', 'knopf', () => urteilen(e.slug, 'frei')));
    knoepfe.append(
      knopf('Überarbeiten …', 'knopf knopf--leise', () => {
        notizOffen = notizOffen === e.slug ? null : e.slug;
        zeichnen();
      }),
    );
    if (stand !== 'verwerfen')
      knoepfe.append(
        knopf('Verwerfen', 'knopf knopf--leise', async () => {
          if (confirm(`„${e.titel}“ verwerfen? Der Entwurf wird beim nächsten Lauf gelöscht.`)) await urteilen(e.slug, 'verwerfen');
        }),
      );
    k.append(knoepfe);

    if (notizOffen === e.slug) {
      const f = knoten('form', 'bl-form');
      const t = knoten('textarea');
      t.rows = 3;
      t.maxLength = 2000;
      t.placeholder = 'Was soll anders werden? z. B. „Kürzer, mehr zur Ausrüstung, ohne die Tabelle“';
      t.value = u?.urteil === 'ueberarbeiten' ? (u.notiz ?? '') : '';
      const senden = knoten('button', 'knopf', 'Zur Überarbeitung');
      senden.type = 'submit';
      f.append(t, senden);
      f.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        senden.disabled = true;
        await urteilen(e.slug, 'ueberarbeiten', t.value);
        senden.disabled = false;
      });
      k.append(f);
      requestAnimationFrame(() => t.focus());
    }
    return k;
  }

  function zeichnen() {
    entwuerfeEl.replaceChildren();
    const warten = entwuerfe.filter((e) => (urteile.get(e.slug)?.urteil ?? 'offen') === 'offen').length;
    zaehler(warten);
    anzahl.textContent = entwuerfe.length ? String(entwuerfe.length) : '';
    if (!entwuerfe.length) entwuerfeEl.append(knoten('p', 'bl-leer', 'Gerade kein Entwurf. Der nächste kommt mit dem nächsten Lauf der Aufgabe.'));
    else
      // Wartende zuerst
      [...entwuerfe]
        .sort((a, b) => Number((urteile.get(a.slug)?.urteil ?? 'offen') !== 'offen') - Number((urteile.get(b.slug)?.urteil ?? 'offen') !== 'offen'))
        .forEach((e) => entwuerfeEl.append(karte(e)));

    erschienenEl.replaceChildren();
    if (!erschienen.length) erschienenEl.append(knoten('p', 'bl-leer', 'Noch nichts erschienen.'));
    for (const e of erschienen) {
      const a = knoten('a', 'bl-zeile');
      a.href = e.pfad;
      a.target = '_blank';
      a.rel = 'noopener';
      a.append(knoten('span', 'etikett bl-datum', datumFmt.format(new Date(`${e.datum}T00:00:00Z`))));
      a.append(knoten('span', 'bl-zeile-titel', e.titel));
      a.append(knoten('span', 'etikett bl-datum', e.rubrik));
      erschienenEl.append(a);
    }
  }

  return {
    async sichtbar(an: boolean) {
      if (an) await laden();
      else if (!geladen) await laden();
      geladen = true;
    },
  };
}
