/**
 * Blog (Simon, 21.12.2026: „Blogposts bei der Google Search Console … Können wir sowas für Club Ludwig bauen?“).
 * Artikel als Markdown in `src/blog/<adresse>.md` – Dateiname = Adresse unter /blog/<adresse>/.
 *
 * Anders als das Wiki (erklärt die App) beantwortet der Blog Fragen, die Leute googeln, ohne Club Ludwig
 * zu kennen: Langstrecke, Schritte zählen, Termine. Jeder Artikel führt am Ende in die App (/los/ mit utm).
 *
 * Kopf jedes Artikels:
 *   titel        – Überschrift (so, wie man danach sucht – „Wie viele Schritte sind 100 km?“)
 *   kurz         – ein, zwei Sätze, 120–160 Zeichen (Vorspann, Übersicht, Beschreibung für Google)
 *   datum        – erschienen (JJJJ-MM-TT); bei Entwürfen das geplante Datum
 *   geaendert    – zuletzt inhaltlich geändert (optional, sonst datum)
 *   rubrik       – Schlüssel aus RUBRIKEN
 *   suchbegriff  – die Suchanfrage, auf die der Artikel zielt (nur zur Planung, wird nicht gezeigt)
 *   stichworte   – weitere Suchwörter (nur zur Planung)
 *   blick        – 3–5 Sätze für den Kasten „Auf einen Blick“
 *   faq          – [Frage, Antwort]-Paare: Abschnitt „Häufige Fragen“ + FAQ-Daten für Suchmaschinen
 *   wiki         – Adressen von Wiki-Artikeln („Im Club-Wiki“)
 *   siehe        – Adressen anderer Blog-Artikel
 *   quellen      – [Name, Adresse]-Paare für Zahlen und Aussagen von außen (optional)
 *   entwurf      – true: nicht gelistet, nicht in der Sitemap, nur unter /blog/entwurf/<adresse>/ (noindex)
 *
 * Eine Zeile `::name` im Text setzt ein Schaubild aus dem Wiki (components/wiki/Grafik.astro).
 *
 * Öffentlich wie das Wiki: nichts Internes, keine Codes, keine Mitgliedernamen, nichts vor seinem Start,
 * keine Heilversprechen. Freigegeben wird über /intern/#blog (club_blog_urteile, App-Repo supabase/blog.sql).
 */
import type { MarkdownHeading, MarkdownInstance } from 'astro';

export type RubrikId = 'langstrecke' | 'schritte' | 'termine' | 'club';

export interface BlogKopf {
  titel: string;
  kurz: string;
  datum: string;
  geaendert?: string;
  rubrik: RubrikId;
  suchbegriff?: string;
  stichworte?: string[];
  blick?: string[];
  faq?: [string, string][];
  wiki?: string[];
  siehe?: string[];
  quellen?: [string, string][];
  entwurf?: boolean;
}

export const RUBRIKEN: { id: RubrikId; nr: string; name: string; zeile: string }[] = [
  { id: 'langstrecke', nr: 'I', name: 'Langstrecke', zeile: 'Märsche, 24 Stunden, Backyard – vorbereiten, durchhalten, ankommen.' },
  { id: 'schritte', nr: 'II', name: 'Schritte', zeile: 'Zählen, vergleichen, verstehen – Handy, Uhr, Apple Health, Health Connect.' },
  { id: 'termine', nr: 'III', name: 'Termine', zeile: 'Wann und wo marschiert wird – aus dem Marschkalender.' },
  { id: 'club', nr: 'IV', name: 'Aus dem Club', zeile: 'Zahlen und Geschichten aus Club Ludwig.' },
];

export interface BlogArtikel extends BlogKopf {
  slug: string;
  ueberschriften: MarkdownHeading[];
  /** fertiges HTML – Zeilen `::name` darin werden zu Schaubildern */
  html: () => Promise<string>;
  /** Lesezeit in Minuten (200 Wörter je Minute) */
  minuten: number;
}

const dateien = import.meta.glob<MarkdownInstance<BlogKopf>>('../blog/*.md', { eager: true });

const woerter = (text: string) => text.replace(/<[^>]+>|[|#*>_-]+/g, ' ').split(/\s+/).filter(Boolean).length;

const ALLE: BlogArtikel[] = Object.entries(dateien)
  .map(([pfad, datei]) => {
    const roh = datei.rawContent();
    const faqWoerter = (datei.frontmatter.faq ?? []).reduce((s, [f, a]) => s + woerter(`${f} ${a}`), 0);
    return {
      ...datei.frontmatter,
      datum: String(datei.frontmatter.datum).slice(0, 10),
      geaendert: datei.frontmatter.geaendert ? String(datei.frontmatter.geaendert).slice(0, 10) : undefined,
      slug: pfad.split('/').pop()!.replace(/\.md$/, ''),
      ueberschriften: datei.getHeadings(),
      html: () => Promise.resolve(datei.compiledContent()),
      minuten: Math.max(2, Math.round((woerter(roh) + faqWoerter) / 200)),
    };
  })
  .sort((a, b) => b.datum.localeCompare(a.datum) || a.titel.localeCompare(b.titel, 'de'));

/** Veröffentlicht, neueste zuerst. */
export const ARTIKEL = ALLE.filter((a) => !a.entwurf);
/** Entwürfe – nur über /blog/entwurf/<adresse>/ und /intern/#blog. */
export const ENTWUERFE = ALLE.filter((a) => a.entwurf);

export const artikelVon = (slug: string) => ARTIKEL.find((a) => a.slug === slug);
export const rubrikVon = (id: RubrikId) => RUBRIKEN.find((r) => r.id === id) ?? RUBRIKEN[0];
export const blogPfad = (a: Pick<BlogArtikel, 'slug' | 'entwurf'>) => (a.entwurf ? `/blog/entwurf/${a.slug}/` : `/blog/${a.slug}/`);

/** Weg in die App – über /los/ (zählt still, gibt die Quelle an die Stores weiter). */
export const appPfad = (slug: string) => `/los/?utm_source=blog&utm_medium=artikel&utm_campaign=${encodeURIComponent(slug)}`;

const datumFmt = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const datumLang = (iso: string) => datumFmt.format(new Date(`${iso}T00:00:00Z`));
