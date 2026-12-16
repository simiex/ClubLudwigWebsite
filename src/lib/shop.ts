/**
 * Shop (Simon, 13.12.2026: „Shop-Landingpage inkl. Stripe für meine Tapstitch-Produkte“).
 *
 * Eine Quelle für alles: src/data/shop.json. Die Seiten zeichnen daraus, der
 * Warenkorb im Browser rechnet damit, und die Edge Function `shop` (Weg kasse)
 * liest dieselbe Datei als /shop/katalog.json – der Preis an der Kasse kommt
 * also nie aus dem Browser. Die Rechnung hier (Preis je Wahl, Versand) steht
 * deshalb ein zweites Mal in supabase/functions/_shared/shop.ts; beide
 * gleich halten.
 *
 * Tapstitch hat keine offene Schnittstelle: bezahlte Bestellungen landen in
 * `shop_bestellungen`, Simon bekommt einen Push und gibt sie in Tapstitch auf
 * (/intern/#shop). Siehe SHOP.md.
 */
import roh from '../data/shop.json';
import { versandAus, type Katalog } from './shop-rechnen';

export * from './shop-rechnen';

export const katalog = roh as unknown as Katalog;

/** Nur, was im Shop steht und zu kaufen ist (ohne `bald`). */
export const produkte = katalog.produkte.filter((p) => p.aktiv !== false && !p.bald);

/** Angeteaserte Stücke – nur Titel, Text und Bild, damit Name und Preis nirgends in der Seite stehen. */
export const baldStuecke = katalog.produkte
  .filter((p) => p.aktiv !== false && p.bald)
  .map((p) => ({ titel: p.bald!.titel, text: p.bald!.text, bild: p.bald!.bild }));

/** Versand in Cent für eine Zwischensumme. */
export function versandFuer(zwischensumme: number): number {
  return versandAus(katalog.versand, zwischensumme);
}

/** Was der Browser braucht – ohne `tapstitch`. */
export function fuerBrowser(k: Katalog = katalog) {
  return {
    steuer: k.steuer,
    lieferzeit: k.lieferzeit,
    versand: k.versand,
    produkte: k.produkte
      .filter((p) => p.aktiv !== false && !p.bald)
      .map(({ tapstitch: _t, ...rest }) => rest),
  };
}

