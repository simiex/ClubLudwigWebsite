/**
 * Shop: Typen und reine Rechnungen – ohne den Katalog selbst, damit das
 * Browser-Skript (src/scripts/shop.ts) die JSON-Datei nicht mitschleppt.
 * Der Katalog und was ihn liest: src/lib/shop.ts.
 */
export type Option = {
  /** „Größe“, „Farbe“ … – so steht es an der Kasse. */
  name: string;
  werte: string[];
  /** Nur bei Farben: Muster je Wert, z. B. { "Schwarz": "#1d1d1b" }. */
  muster?: Record<string, string>;
};

export type Produkt = {
  /** a–z, 0–9, Bindestrich. Wird Teil der Adresse /shop/<id>/. */
  id: string;
  name: string;
  /** Ein Satz unter dem Namen in der Übersicht. */
  kurz: string;
  beschreibung: string[];
  /** Material, Druck, Passform, Pflege – je Zeile ein Punkt. */
  details?: string[];
  /** Grundpreis in Cent, inkl. MwSt. */
  preis: number;
  /** Aufpreis in Cent je Optionswert, z. B. { "XXL": 300 }. */
  aufpreis?: Record<string, number>;
  /** Pfade unter /public, erstes Bild = Titelbild. */
  bilder: string[];
  /** Eigene Bilder je Optionswert (meist Farbe) – gehen vor `bilder`. */
  bilder_je?: Record<string, string[]>;
  optionen?: Option[];
  /** Ausverkauft: ein Wert („XXL“) oder eine Kombination („XXL / Natur“). */
  ausverkauft?: string[];
  /** false = nicht im Shop, nicht kaufbar. */
  aktiv?: boolean;
  /** true = kaufbar, aber nicht in der Übersicht und der Sitemap (nur über einen eigenen Weg, z. B. /vollgas/). */
  versteckt?: boolean;
  /**
   * Noch nicht zu kaufen, nur angeteasert: In der Übersicht steht eine Karte nur mit `titel`, `text` und dem (verpixelten) `bild` –
   * ohne Name, Preis und Link. Keine Produktseite, nicht im Katalog der Kasse, nicht in der Sitemap. Zum Start den Eintrag löschen.
   */
  bald?: { titel: string; text: string; bild: string };
  /** Schild „NEU“ in der Übersicht. */
  neu?: boolean;
  /** Nur auf Zeit, z. B. „Nur bis Ende Januar“ – Stempel in der Übersicht, Zeile am Preis (Produktseite, /vollgas/). Nur ein Hinweis: verkauft wird, bis das Stück herausgenommen wird. */
  nur_bis?: string;
  /** Größentabelle: Kopf und Zeilen, z. B. [["S","50","70"], …]. */
  groessen?: { kopf: string[]; zeilen: string[][] };
  /** Kurzer Hinweis unter der Größenwahl, z. B. „Fällt kurz aus – lieber eine Größe größer.“ */
  groessen_hinweis?: string;
  /** Nur für dich: wie das Stück in Tapstitch heißt (steht in /intern/#shop). */
  tapstitch?: string;
};

export type Katalog = {
  steuer: string;
  lieferzeit: string;
  versand: {
    name: string;
    /** Cent */
    preis: number;
    /** Ab dieser Zwischensumme (Cent) kostenlos; null = nie. */
    frei_ab: number | null;
    tage_min: number;
    tage_max: number;
    /** ISO-Ländercodes, in die geliefert wird. */
    laender: string[];
  };
  /** Telefonnummer an der Kasse abfragen (manche Paketdienste brauchen sie). */
  telefon: boolean;
  /** AGB-Häkchen an der Kasse – erst einschalten, wenn bei Stripe die AGB-Adresse hinterlegt ist. */
  agb_haken: boolean;
  produkte: Produkt[];
};

export type Wahl = Record<string, string>;

export const euro = (cent: number) =>
  (cent / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });

/** „M / Schwarz“ – in der Reihenfolge der Optionen. */
export function varianteText(p: Produkt, wahl: Wahl): string {
  return (p.optionen ?? []).map((o) => wahl[o.name]).filter(Boolean).join(' / ');
}

/** Gilt die Wahl (jede Option belegt, jeder Wert bekannt)? */
export function wahlGueltig(p: Produkt, wahl: Wahl): boolean {
  return (p.optionen ?? []).every((o) => o.werte.includes(wahl[o.name]));
}

export function istAusverkauft(p: Produkt, wahl: Wahl): boolean {
  const aus = p.ausverkauft ?? [];
  if (aus.length === 0) return false;
  const werte = (p.optionen ?? []).map((o) => wahl[o.name]);
  return aus.includes(werte.join(' / ')) || werte.some((w) => aus.includes(w));
}

/** Einzelpreis in Cent für diese Wahl. */
export function preisFuer(p: Produkt, wahl: Wahl): number {
  return Object.values(wahl).reduce((s, w) => s + (p.aufpreis?.[w] ?? 0), p.preis);
}

/** Niedrigster Preis über alle Wahlmöglichkeiten – für „ab …“. */
export function preisAb(p: Produkt): { cent: number; ab: boolean } {
  const auf = Object.values(p.aufpreis ?? {});
  return { cent: p.preis + Math.min(0, ...auf), ab: auf.some((a) => a !== 0) };
}

/** Bilder für die Wahl: eigene je Wert gehen vor. */
export function bilderFuer(p: Produkt, wahl: Wahl): string[] {
  for (const w of Object.values(wahl)) {
    const b = p.bilder_je?.[w];
    if (b?.length) return b;
  }
  return p.bilder;
}

/** Versand in Cent für eine Zwischensumme. */
export function versandAus(v: Katalog['versand'], zwischensumme: number): number {
  return v.frei_ab != null && zwischensumme >= v.frei_ab ? 0 : v.preis;
}

/** Adresse der Edge Function, die die Stripe-Kasse öffnet. */
export const KASSE_URL = 'https://glkugldixsgtiqwdjouj.supabase.co/functions/v1/shop/kasse';
export const WIDERRUF_URL = 'https://glkugldixsgtiqwdjouj.supabase.co/functions/v1/shop/widerruf';
/** Stiller Zähler (club_shop_zaehlen, supabase/shop-zaehler.sql im App-Repo) – nur Zahlen je Tag, keine Person, kein Cookie. */
export const ZAEHLER_URL = 'https://glkugldixsgtiqwdjouj.supabase.co/rest/v1/rpc/club_shop_zaehlen';
export const ZAEHLER_SCHLUESSEL = 'sb_publishable_3qcl4FGcXKcET-GbXb2uqA_UBeAg0r9';
/** Nur für /intern/#shop (Admins): Status setzen mit Versandmail, Bestätigung erneut senden. */
export const INTERN_URL = 'https://glkugldixsgtiqwdjouj.supabase.co/functions/v1/shop/intern';
export const KORB_SCHLUESSEL = 'clubludwig.shop.korb.v1';
