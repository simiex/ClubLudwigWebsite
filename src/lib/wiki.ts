/**
 * Club-Wiki: Artikel als Markdown in `src/wiki/*.md` (Dateiname = Adresse).
 *
 * Kopf jedes Artikels:
 *   titel       – Überschrift
 *   kurz        – ein Satz (Vorspann, Suche, Übersicht, Linkvorschau)
 *   kapitel     – Schlüssel aus KAPITEL
 *   reihe       – Reihenfolge im Kapitel
 *   stichworte  – für die Suche
 *   infobox     – [Bezeichnung, Wert]-Paare für den Kasten
 *   siehe       – Adressen anderer Artikel („Siehe auch“)
 *
 * Neuer Artikel: Datei anlegen – Übersicht, Register, Suche und sitemap.xml
 * nehmen ihn von selbst. Nichts Internes hineinschreiben (Funktionsnamen,
 * Admin-Dinge, Codes) – die Seite ist öffentlich.
 */
import type { MarkdownHeading, MarkdownInstance } from 'astro';

export interface WikiKopf {
  titel: string;
  kurz: string;
  kapitel: KapitelId;
  reihe: number;
  stichworte?: string[];
  infobox?: [string, string][];
  siehe?: string[];
}

export type KapitelId = 'grundlagen' | 'wettbewerb' | 'sammeln' | 'gemeinsam' | 'app';

export const KAPITEL: { id: KapitelId; nr: string; name: string; zeile: string }[] = [
  { id: 'grundlagen', nr: 'I', name: 'Grundlagen', zeile: 'Schritte, Ziel, Serie – worauf alles aufbaut.' },
  { id: 'wettbewerb', nr: 'II', name: 'Wettbewerb', zeile: 'Liga, Duelle, Karten, Saisons und Turniere.' },
  { id: 'sammeln', nr: 'III', name: 'Begleiter & Sammeln', zeile: 'Weggefährte, Rahmen, Profil, Laden und Premium.' },
  { id: 'gemeinsam', nr: 'IV', name: 'Gemeinsam', zeile: 'Märsche, Chats, Einladen und Club-Ziele.' },
  { id: 'app', nr: 'V', name: 'App & Nachschlagen', zeile: 'Design, Widget, Uhr, Glossar und Chronik.' },
];

export interface WikiArtikel extends WikiKopf {
  slug: string;
  Content: MarkdownInstance<WikiKopf>['Content'];
  ueberschriften: MarkdownHeading[];
  /** fertiges HTML – Zeilen `::name` darin ersetzt die Artikelseite durch Schaubilder (components/wiki/Grafik.astro) */
  html: () => Promise<string>;
}

const dateien = import.meta.glob<MarkdownInstance<WikiKopf>>('../wiki/*.md', { eager: true });

const kapitelPos = (k: KapitelId) => KAPITEL.findIndex((x) => x.id === k);

export const ARTIKEL: WikiArtikel[] = Object.entries(dateien)
  .map(([pfad, datei]) => ({
    ...datei.frontmatter,
    slug: pfad.split('/').pop()!.replace(/\.md$/, ''),
    Content: datei.Content,
    ueberschriften: datei.getHeadings(),
    html: () => Promise.resolve(datei.compiledContent()),
  }))
  .sort((a, b) => kapitelPos(a.kapitel) - kapitelPos(b.kapitel) || a.reihe - b.reihe);

export const artikelVon = (slug: string) => ARTIKEL.find((a) => a.slug === slug);
export const kapitelVon = (id: KapitelId) => KAPITEL.find((k) => k.id === id)!;
export const wikiPfad = (slug: string) => `/wiki/${slug}/`;

/** Stand des Wikis – steht unter jedem Artikel. Beim Überarbeiten anpassen. */
export const WIKI_STAND = 'Dezember 2026';
