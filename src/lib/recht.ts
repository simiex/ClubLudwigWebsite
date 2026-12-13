/**
 * Gemeinsame Angaben der Shop-Rechtstexte (AGB, Widerruf, Versand) und der
 * Bestellmail – aus src/config/site.ts, nie doppelt geschrieben.
 */
import { contact, legal, resolve } from '../config/site';
import { katalog } from './shop';

export const anbieter = {
  name: resolve(legal.providerName) ?? '',
  strasse: resolve(legal.street) ?? '',
  ort: `${resolve(legal.postalCode) ?? ''} ${resolve(legal.city) ?? ''}`.trim(),
  email: resolve(contact.email) ?? '',
  ustId: legal.vatId,
};

const regionen = new Intl.DisplayNames(['de'], { type: 'region' });
export const laenderText = (codes: string[] = katalog.versand.laender) => {
  const namen = codes.map((c) => regionen.of(c) ?? c);
  return namen.length > 1 ? `${namen.slice(0, -1).join(', ')} und ${namen.at(-1)}` : (namen[0] ?? '');
};

/** Stand der Rechtstexte – bei jeder inhaltlichen Änderung neu setzen. */
export const RECHT_STAND = '13. Dezember 2026';
