/**
 * ============================================================================
 * ZENTRALE KONFIGURATION – Club Ludwig
 * ============================================================================
 * Alle veränderlichen Inhalte (Kontakt, Social-Links, Kennzahlen, Rechtsangaben)
 * stehen ausschließlich hier. Kein Wert darf hartkodiert in Komponenten liegen.
 *
 * Konvention:
 *   TODO_REQUIRED  → muss vor dem Livegang gesetzt werden.
 *                    `npm run build` bricht ab, solange der Wert gesetzt ist.
 *   null           → Wert liegt (noch) nicht vor. Die betroffene Anzeige wird
 *                    vollständig ausgeblendet, statt einen Platzhalter zu zeigen.
 * ============================================================================
 */

/** Marker für rechtlich notwendige Angaben, die den Production-Build blockieren. */
export const TODO_REQUIRED = '__TODO_REQUIRED__' as const;

export type Todo = typeof TODO_REQUIRED;

/* -------------------------------------------------------------------------- */
/* Domain                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Die Domain – ohne Schema, ohne Schrägstrich.
 *
 * WARUM SIE EINE EIGENE ZEILE BEKOMMT
 * Sie stand an vierzehn Stellen in acht Dateien, und `astro.config.mjs` trug
 * sie ein zweites Mal ein, obwohl diese Datei laut ihrer eigenen Überschrift
 * die zentrale Konfiguration ist. Als clubludwig.de im September 2026 wegfiel,
 * war nicht das Ändern der Aufwand, sondern das Finden.
 *
 * .app IST HTTPS-ONLY
 * Google hat die Top-Level-Domain in die HSTS-Preload-Liste eintragen lassen.
 * Jeder Browser erzwingt TLS, bevor er die erste Anfrage schickt. Ein Link auf
 * http:// ist dort kein unverschlüsselter Link, sondern gar keiner – darum
 * steht das Schema hier fest und wird nicht an jeder Aufrufstelle neu
 * geschrieben.
 *
 * NICHT BETROFFEN
 * clubludwig.shop (Shopify) ist seit 2026 aus; der Shop liegt unter /shop/ (SHOP.md).
 * `de.clubludwig.app` in der App ist die Bundle-ID, keine Adresse – wer die
 * ändert, veröffentlicht eine andere App.
 *
 * NICHT VON HIER BEDIENT
 * supabase/functions/ läuft in Deno und wird getrennt deployt; dort kommt die
 * Domain aus der Umgebungsvariablen SITE_URL. Siehe NEWSLETTER.md.
 */
export const DOMAIN = 'clubludwig.app';

/** true, wenn ein Wert noch der Platzhalter-Marker ist. */
export function isTodo(value: unknown): value is Todo {
  return value === TODO_REQUIRED;
}

/**
 * Gibt den Wert zurück – oder null, wenn er noch ein Platzhalter ist.
 * Damit lassen sich Blöcke sauber ausblenden: `{resolve(x) && <div>…</div>}`
 */
export function resolve<T>(value: T | Todo | null | undefined): T | null {
  if (value == null || isTodo(value)) return null;
  return value;
}

/* -------------------------------------------------------------------------- */
/* Abschaltbare Bereiche                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Bereiche, die vorübergehend ruhen sollen, ohne dass Code verloren geht.
 *
 * `monatsliga: false` blendet den Punkt aus der Kopfnavigation und dem Fuß aus
 * und lässt die Liga-Karte in „Mein Bereich" weg. Die Seite selbst liegt unter
 * `src/pages/_liga/`; der Unterstrich hält Astro davon ab, daraus eine Route zu
 * bauen. Datenbank, RPC `step_league` und das Skript bleiben unangetastet.
 *
 * Zum Reaktivieren sind es zwei Handgriffe:
 *   1. hier auf `true` setzen
 *   2. den Ordner `src/pages/_liga/` zurück nach `src/pages/liga/` schieben
 */
export const features = {
  monatsliga: false,
} as const;

/* -------------------------------------------------------------------------- */
/* Allgemein                                                                   */
/* -------------------------------------------------------------------------- */

export const site = {
  name: 'Club Ludwig',
  tagline: "From Beethoven's City to the Trails",
  claim: 'Gemeinsam raus. Gemeinsam weiter.',
  city: 'Bonn',
  country: 'Germany',
  locale: 'de-DE',
  /** Finale Domain – wird für Canonical-, OG- und schema.org-URLs genutzt. */
  url: `https://${DOMAIN}`,
} as const;

/* -------------------------------------------------------------------------- */
/* App                                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Die Startseite zeigt nur noch die App – je eine Fahrkarte für iOS und
 * Android. Die QR-Codes dort werden beim Build aus diesen Links erzeugt – neuer
 * Link hier, neu deployen, fertig.
 */
export const app = {
  name: 'Club Ludwig App',
  /** Die App im App Store (iOS). */
  appStore: 'https://apps.apple.com/de/app/club-ludwig/id6805126860',
  /** Apple-ID der App – für das Smart-App-Banner in Safari. */
  appStoreId: '6805126860',
  /** Die App bei Google Play (Android, live seit 6.11.2026). */
  playStore: 'https://play.google.com/store/apps/details?id=de.clubludwig.app',
} as const;

/* -------------------------------------------------------------------------- */
/* Kontakt                                                                     */
/* -------------------------------------------------------------------------- */

export const contact = {
  email: `simon@${DOMAIN}` as string | Todo,
  /** Optional – wird ausgeblendet, solange null. */
  phone: null as string | null,
} as const;

/* -------------------------------------------------------------------------- */
/* Social & externe Profile                                                    */
/* -------------------------------------------------------------------------- */

export const social = {
  instagram: 'https://www.instagram.com/clubludwig/',
  strava: 'https://strava.app.link/ecgsqmoG84b',
  /** Eigener Shop mit Stripe (Simon, 13.12.2026) – vorher Shopify unter clubludwig.shop, das gibt es nicht mehr. */
  shop: '/shop/',
} as const;

/** Nur Einträge mit URL werden gerendert. Der Shop ist kein fremdes Profil mehr – er steht oben im Menü. */
export const socialLinks = [
  { label: 'Instagram', href: social.instagram },
  { label: 'Strava', href: social.strava },
].filter((l) => Boolean(resolve(l.href)));

/* -------------------------------------------------------------------------- */
/* Urban Sports Club                                                           */
/* -------------------------------------------------------------------------- */

export const urbanSports = {
  /** Haupt-CTA „Mitwandern“ – der Standort Hofgarten ist der Einstiegspunkt. */
  primaryVenueId: 'hofgarten',
  partnerName: 'Urban Sports Club',
} as const;

/* -------------------------------------------------------------------------- */
/* Kennzahlen                                                                  */
/* -------------------------------------------------------------------------- */
/**
 * null = wird auf der Seite vollständig ausgeblendet (kein Platzhalter!).
 * Erst eintragen, wenn belastbare Zahlen vorliegen.
 */
export const stats = {
  /** Anzahl Mitglieder, z. B. 240 */
  memberCount: null as number | null,
  /** Gemeinsam gegangene Kilometer, z. B. 1900 */
  kilometersTogether: null as number | null,
} as const;

/**
 * Die Landingpage für Anzeigen (/los, Simon 7.12.2026). Die Zahlen sind echte
 * Abfragen aus der App-Datenbank – nur ändern, wenn sie neu gezählt sind, und
 * `stand` mitziehen (Werbung mit falschen Zahlen ist irreführend).
 */
export const los = {
  stand: 'Dezember 2026',
  /** Anteil der Konten mit Schritten in den letzten 7 Tagen (153 von 186 am 7.12.). */
  aktivProWoche: 82,
  /** Schnitt je Tag mit Schritten, letzte 30 Tage (12.824 am 7.12.). */
  schritteProTag: 12800,
  /** Die Weltreise: 53 Mio. Schritte zusammen. */
  weltreiseMio: 53,
  /**
   * Anbieter-Token für Kampagnen-Links in den App Store (App Store Connect →
   * App-Analyse → Kampagnen-Link erzeugen, die Zahl hinter `pt=`). Solange null,
   * zeigt Apple die Seite nur als „Web-Referrer“ clubludwig.app.
   */
  appStoreAnbieter: '129357241' as string | null,
} as const;

/* -------------------------------------------------------------------------- */
/* Partner                                                                     */
/* -------------------------------------------------------------------------- */

export const partners: readonly string[] = ['Urban Sports Club', 'Wellhub'];

/* -------------------------------------------------------------------------- */
/* Rechtliches – blockiert den Production-Build, solange TODO_REQUIRED         */
/* -------------------------------------------------------------------------- */

export const legal = {
  /** Vollständiger Name des Diensteanbieters (§ 5 DDG) */
  providerName: 'Simon Lanzrath' as string | Todo,
  /** Straße und Hausnummer – Postfach ist nicht zulässig */
  street: 'Sankt Augustiner Str. 11' as string | Todo,
  postalCode: '53225' as string | Todo,
  city: 'Bonn' as string | Todo,
  /** Inhaltlich Verantwortlicher nach § 18 Abs. 2 MStV */
  responsibleName: 'Simon Lanzrath' as string | Todo,
  /** Rechtsform: 'privat' | 'verein' | 'gewerbe' – steuert Pflichtangaben */
  entityType: 'gewerbe' as 'privat' | 'verein' | 'gewerbe' | Todo,
  /** Nur bei Gewerbe/Verein: USt-IdNr. bzw. Registereintrag. Sonst null. */
  vatId: 'DE435108927' as string | null,
  registerEntry: null as string | null,
} as const;

/* -------------------------------------------------------------------------- */
/* Hosting (für die Datenschutzerklärung)                                      */
/* -------------------------------------------------------------------------- */

export const hosting = {
  provider: 'Cloudflare, Inc.',
  privacyUrl: 'https://www.cloudflare.com/privacypolicy/',
} as const;
