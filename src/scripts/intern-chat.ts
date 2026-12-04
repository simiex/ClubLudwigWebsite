/**
 * Nachrichten im internen Bereich (/intern/, Reiter „Nachrichten“): Clubchat und
 * Direktchats am PC lesen und beantworten (Simon, 4.12.2026).
 *
 * Gleiche Wege wie die App (ClubLudwigAppV2, src/lib/supabase.ts und app/(tabs)/chat.tsx):
 *   Club:   club_chat_verlauf (Seiten), Senden per Insert in club_chat_messages, club_chat_gesehen
 *   Direkt: club_direct_threads, club_direct_seite, club_direct_send, club_direct_mark_read,
 *           danach Push über die Edge Function `push` (Kategorie `direkt`, wie die App)
 *   Neu:    club_chat_members (Suche), Zähler über club_chat_hinweis
 * Live über Realtime wie die App (nur als Anstoß zum Nachladen), sonst alle 20 s.
 *
 * Namen und Texte kommen von Mitgliedern: nur per textContent einsetzen, nie als HTML.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

type Nachricht = {
  id: string;
  user_id?: string;
  sender_id?: string;
  display_name: string | null;
  avatar_url: string | null;
  body: string;
  created_at: string;
  reaktionen?: Record<string, number> | null;
};
type Thread = {
  user_id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  last_body: string;
  last_created_at: string;
  unread_count: number;
};
type Mitglied = { user_id: string; display_name: string | null; username: string | null; avatar_url: string | null };

const SEITE = 50;
const ZEICHEN: Record<string, string> = {
  herz: '❤️', applaus: '👏', party: '🎉', tanne: '🎄', schneemann: '⛄', sonne: '☀️', daumen: '👍', feuer: '🔥',
  muskel: '💪', lachen: '😂', wow: '😮', schuh: '👟', umarmung: '🫶', fuchs: '🦊', otter: '🦦', murmel: '🐹', dohle: '🐦',
};

const uhr = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Berlin' });
const tagFmt = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Berlin' });
const kurzFmt = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', timeZone: 'Europe/Berlin' });
const tagSchluessel = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

function wann(iso: string) {
  const heute = tagSchluessel(new Date().toISOString());
  return tagSchluessel(iso) === heute ? uhr.format(new Date(iso)) : kurzFmt.format(new Date(iso));
}

function fehltFunktion(error: { code?: string; message?: string } | null) {
  return !!error && (error.code === 'PGRST202' || /could not find the function/i.test(error.message ?? ''));
}

function knoten<K extends keyof HTMLElementTagNameMap>(tag: K, klasse?: string, text?: string) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
}

function bild(url: string | null, name: string, groesse = 34) {
  const b = knoten('span', 'nb-bild');
  b.style.width = b.style.height = `${groesse}px`;
  if (url && /^https:\/\//.test(url)) {
    const i = document.createElement('img');
    i.src = url;
    i.alt = '';
    i.loading = 'lazy';
    i.referrerPolicy = 'no-referrer';
    i.addEventListener('error', () => i.remove());
    b.append(i);
  }
  b.dataset.kuerzel = (name.trim()[0] ?? '?').toUpperCase();
  return b;
}

export function initNachrichten(root: HTMLElement, supabase: SupabaseClient, ich: string, zaehler: (n: number) => void) {
  const $ = <T extends HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const liste = $('[data-nb-threads]');
  const verlauf = $('[data-nb-verlauf]');
  const kopf = $('[data-nb-kopf]');
  const form = $<HTMLFormElement>('[data-nb-form]');
  const feld = $<HTMLTextAreaElement>('[data-nb-text]');
  const meldung = $('[data-nb-meldung]');
  const suche = $<HTMLInputElement>('[data-nb-suche]');
  const treffer = $('[data-nb-treffer]');

  /** 'club' oder die Mitglieds-ID des Gegenübers. */
  let offen: string = 'club';
  let partner: { name: string; avatar: string | null } | null = null;
  let nachrichten: Nachricht[] = [];
  let mehr = false;
  let threads: Thread[] = [];
  let clubUngelesen = 0;
  let sichtbar = false;
  let eigenerName = 'Mitglied';
  let eigenesBild: string | null = null;

  void (async () => {
    const { data } = await supabase.rpc('my_dashboard');
    const p = (data as { profile?: { display_name?: string; username?: string; avatar_url?: string | null } } | null)?.profile;
    if (p) {
      eigenerName = p.display_name || p.username || 'Mitglied';
      eigenesBild = p.avatar_url ?? null;
    }
  })();

  /* ---------- Laden ---------- */
  async function seiteHolen(vor: string | null): Promise<{ liste: Nachricht[]; mehr: boolean }> {
    if (offen === 'club') {
      let { data, error } = await supabase.rpc('club_chat_verlauf', { p_limit: SEITE, p_vor: vor });
      if (fehltFunktion(error)) ({ data, error } = await supabase.rpc('club_chat_seite', { p_limit: SEITE, p_vor: vor }));
      if (error) throw error;
      const l = (data ?? []) as Nachricht[];
      return { liste: l, mehr: l.length >= SEITE };
    }
    const { data, error } = await supabase.rpc('club_direct_seite', { p_other: offen, p_limit: SEITE, p_vor: vor });
    if (error) throw error;
    const l = (data ?? []) as Nachricht[];
    return { liste: l, mehr: l.length >= SEITE };
  }

  async function threadsLaden() {
    const [{ data }, hinweis] = await Promise.all([supabase.rpc('club_direct_threads'), supabase.rpc('club_chat_hinweis')]);
    threads = (data ?? []) as Thread[];
    const h = (Array.isArray(hinweis.data) ? hinweis.data[0] : hinweis.data) as { club?: number } | null;
    clubUngelesen = offen === 'club' && sichtbar ? 0 : Number(h?.club ?? 0);
    threadsZeichnen();
  }

  async function gespraechLaden(neu = false) {
    const fuer = offen;
    try {
      const { liste: seite, mehr: weiter } = await seiteHolen(null);
      if (fuer !== offen) return;
      const unten = neu || verlauf.scrollHeight - verlauf.scrollTop - verlauf.clientHeight < 80;
      if (neu) {
        nachrichten = seite;
        mehr = weiter;
      } else {
        // Neueste Seite einsetzen, Älteres davor behalten.
        const ids = new Set(seite.map((m) => m.id));
        const erste = seite[0]?.created_at ?? '';
        nachrichten = [...nachrichten.filter((m) => !ids.has(m.id) && m.created_at < erste), ...seite];
      }
      verlaufZeichnen();
      if (unten) verlauf.scrollTop = verlauf.scrollHeight;
      if (sichtbar) {
        if (offen === 'club') await supabase.rpc('club_chat_gesehen');
        else await supabase.rpc('club_direct_mark_read', { p_other: offen });
      }
    } catch (e) {
      meldung.textContent = `Laden fehlgeschlagen: ${(e as Error).message}`;
    }
  }

  async function aeltereLaden() {
    if (!mehr || nachrichten.length === 0) return;
    const fuer = offen;
    const { liste: seite, mehr: weiter } = await seiteHolen(nachrichten[0].created_at);
    if (fuer !== offen) return;
    const ids = new Set(nachrichten.map((m) => m.id));
    const hoeheVorher = verlauf.scrollHeight;
    nachrichten = [...seite.filter((m) => !ids.has(m.id)), ...nachrichten];
    mehr = weiter;
    verlaufZeichnen();
    verlauf.scrollTop = verlauf.scrollHeight - hoeheVorher;
  }

  /* ---------- Zeichnen ---------- */
  function threadsZeichnen() {
    liste.replaceChildren();
    const eintrag = (id: string, name: string, avatar: string | null, zeile: string, zeit: string | null, ungelesen: number) => {
      const b = knoten('button', 'nb-thread');
      b.type = 'button';
      if (id === offen) b.setAttribute('aria-current', 'true');
      if (id === 'club') {
        const s = knoten('span', 'nb-bild nb-bild--club');
        s.style.width = s.style.height = '34px';
        s.textContent = '☀';
        b.append(s);
      } else b.append(bild(avatar, name));
      const mitte = knoten('span', 'nb-thread__mitte');
      mitte.append(knoten('b', '', name), knoten('span', 'nb-thread__zeile', zeile));
      b.append(mitte);
      const rechts = knoten('span', 'nb-thread__rechts');
      if (zeit) rechts.append(knoten('span', 'nb-thread__zeit', zeit));
      if (ungelesen > 0) rechts.append(knoten('span', 'nb-punkt', String(ungelesen)));
      b.append(rechts);
      b.addEventListener('click', () => oeffnen(id, id === 'club' ? null : { name, avatar }));
      liste.append(b);
    };
    eintrag('club', 'Clubchat', null, 'Alle im Club', null, clubUngelesen);
    for (const t of threads) {
      const name = t.display_name || t.username || 'Mitglied';
      eintrag(t.user_id, name, t.avatar_url, t.last_body, t.last_created_at ? wann(t.last_created_at) : null, Number(t.unread_count) || 0);
    }
    zaehler(clubUngelesen + threads.reduce((s, t) => s + (Number(t.unread_count) || 0), 0));
  }

  function verlaufZeichnen() {
    kopf.replaceChildren();
    if (offen === 'club') kopf.append(knoten('b', '', 'Clubchat'), knoten('span', 'etikett leise', 'Alle im Club lesen mit'));
    else if (partner) kopf.append(bild(partner.avatar, partner.name, 28), knoten('b', '', partner.name));

    verlauf.replaceChildren();
    if (mehr) {
      const b = knoten('button', 'knopf knopf--leise nb-mehr', 'Ältere laden');
      b.type = 'button';
      b.addEventListener('click', () => void aeltereLaden());
      verlauf.append(b);
    }
    if (nachrichten.length === 0) verlauf.append(knoten('p', 'nb-leer', 'Noch keine Nachrichten.'));
    let letzterTag = '';
    for (const m of nachrichten) {
      const tag = tagSchluessel(m.created_at);
      if (tag !== letzterTag) {
        verlauf.append(knoten('div', 'nb-tag etikett', tagFmt.format(new Date(m.created_at))));
        letzterTag = tag;
      }
      const von = m.user_id ?? m.sender_id;
      const meins = von === ich;
      const z = knoten('div', meins ? 'nb-msg nb-msg--meins' : 'nb-msg');
      const name = m.display_name || 'Mitglied';
      if (!meins) z.append(bild(m.avatar_url, name, 28));
      const blase = knoten('div', 'nb-blase');
      if (!meins && offen === 'club') blase.append(knoten('b', 'nb-name', name));
      blase.append(knoten('p', 'nb-text', m.body));
      const fuss = knoten('span', 'nb-fuss', uhr.format(new Date(m.created_at)));
      const r = m.reaktionen ?? {};
      const teile = Object.entries(r).filter(([, n]) => Number(n) > 0).map(([k, n]) => `${ZEICHEN[k] ?? '•'} ${n}`);
      if (teile.length) fuss.prepend(knoten('span', 'nb-reakt', teile.join('  ')));
      blase.append(fuss);
      z.append(blase);
      verlauf.append(z);
    }
  }

  async function oeffnen(id: string, p: { name: string; avatar: string | null } | null) {
    offen = id;
    partner = p;
    nachrichten = [];
    mehr = false;
    meldung.textContent = '';
    feld.placeholder = id === 'club' ? 'Nachricht an den ganzen Club …' : `Nachricht an ${p?.name ?? ''} …`;
    verlaufZeichnen();
    threadsZeichnen();
    await gespraechLaden(true);
    await threadsLaden();
    feld.focus();
  }

  /* ---------- Senden ---------- */
  let sendet = false;
  async function senden() {
    const body = feld.value.trim();
    if (!body || sendet) return;
    sendet = true;
    meldung.textContent = '';
    form.querySelector('button')!.disabled = true;
    try {
      if (offen === 'club') {
        const { error } = await supabase
          .from('club_chat_messages')
          .insert({ user_id: ich, display_name: eigenerName, avatar_url: eigenesBild, body });
        if (error) throw error;
      } else {
        const an = offen;
        const { error } = await supabase.rpc('club_direct_send', { p_recipient: an, p_body: body });
        if (error) throw error;
        // Wie die App: Push hinterher, nicht abwarten – die Nachricht ist da, ob er ankommt oder nicht.
        void supabase.functions
          .invoke('push', { body: { an, titel: eigenerName || 'Neue Nachricht', text: body.slice(0, 140), daten: { screen: 'chat', userId: ich }, kategorie: 'direkt' } })
          .catch(() => undefined);
      }
      feld.value = '';
      await gespraechLaden();
      verlauf.scrollTop = verlauf.scrollHeight;
      await threadsLaden();
    } catch (e) {
      meldung.textContent = `Nicht gesendet: ${(e as Error).message}`;
    } finally {
      sendet = false;
      form.querySelector('button')!.disabled = false;
    }
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void senden();
  });
  // Enter schickt ab, Umschalt+Enter macht eine neue Zeile.
  feld.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      void senden();
    }
  });

  /* ---------- Neue Unterhaltung ---------- */
  let suchTakt = 0;
  suche.addEventListener('input', () => {
    clearTimeout(suchTakt);
    const q = suche.value.trim();
    if (q.length < 2) {
      treffer.replaceChildren();
      treffer.hidden = true;
      return;
    }
    suchTakt = window.setTimeout(async () => {
      const { data } = await supabase.rpc('club_chat_members', { p_query: q });
      if (suche.value.trim() !== q) return;
      treffer.replaceChildren();
      for (const m of ((data ?? []) as Mitglied[]).filter((x) => x.user_id !== ich).slice(0, 8)) {
        const name = m.display_name || m.username || 'Mitglied';
        const b = knoten('button', 'nb-treffer');
        b.type = 'button';
        b.append(bild(m.avatar_url, name, 26), knoten('span', '', name));
        b.addEventListener('click', () => {
          suche.value = '';
          treffer.hidden = true;
          void oeffnen(m.user_id, { name, avatar: m.avatar_url });
        });
        treffer.append(b);
      }
      if (!treffer.childElementCount) treffer.append(knoten('p', 'nb-leer', 'Niemand gefunden.'));
      treffer.hidden = false;
    }, 250);
  });

  /* ---------- Live ---------- */
  let live = false;
  let anstoss = 0;
  const nachladen = () => {
    clearTimeout(anstoss);
    anstoss = window.setTimeout(() => {
      if (sichtbar) void gespraechLaden();
      void threadsLaden();
    }, 300);
  };
  supabase
    .channel(`intern-chat-${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'club_chat_messages' }, nachladen)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'club_direct_messages' }, nachladen)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'club_nachricht_herzen' }, nachladen)
    .subscribe((status) => (live = status === 'SUBSCRIBED'));
  // Ohne Live-Kanal alle 20 s; mit Kanal jede 2. Minute, falls ein Ereignis verloren geht.
  let takt = 0;
  window.setInterval(() => {
    takt += 1;
    if (!document.hidden && (!live || takt % 6 === 0)) nachladen();
  }, 20000);
  document.addEventListener('visibilitychange', () => !document.hidden && nachladen());

  void threadsLaden();

  return {
    /** Reiter „Nachrichten“ ist sichtbar geworden bzw. weg. */
    sichtbar(an: boolean) {
      const vorher = sichtbar;
      sichtbar = an;
      if (an && !vorher) {
        verlaufZeichnen();
        void gespraechLaden(nachrichten.length === 0).then(threadsLaden);
      }
    },
  };
}
