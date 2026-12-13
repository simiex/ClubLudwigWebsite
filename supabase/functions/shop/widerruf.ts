/**
 * ============================================================================
 * shop/widerruf – die Widerrufsfunktion (Simon, 13.12.2026)
 * ============================================================================
 * Seit 19.6.2026 Pflicht für Online-Verträge (§ 356a BGB): Formular auf
 * /shop/widerrufen/, Eingang mit Datum und Uhrzeit sofort per Mail bestätigen.
 * POST { name, email, nummer, umfang: 'alles'|'teil', artikel?, nachricht? }
 *   →  { eingang, nummer }
 * Simon bekommt einen Push (Auslöser in der Datenbank) und sieht den Widerruf
 * in /intern/#shop.
 * ============================================================================
 */
import { sendMail } from '../_shared/mailer.ts';
import { cors, json, rpc, widerrufMail } from '../_shared/shop.ts';

const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function widerruf(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { fehler: 'Nur POST.' }, 405);

  let b: Record<string, unknown>;
  try {
    b = await req.json();
  } catch {
    return json(req, { fehler: 'Das Formular kam nicht richtig an.' }, 400);
  }
  const s = (k: string, max: number) => (typeof b[k] === 'string' ? (b[k] as string).trim().slice(0, max) : '');
  const name = s('name', 120);
  const email = s('email', 200);
  const nummer = s('nummer', 20).toUpperCase().replace(/\s+/g, '');
  const umfang = b.umfang === 'teil' ? 'teil' : 'alles';
  const artikel = s('artikel', 600);
  const nachricht = s('nachricht', 1000);

  if (name.length < 2) return json(req, { fehler: 'Bitte gib deinen Namen an.' }, 400);
  if (!MAIL.test(email)) return json(req, { fehler: 'Bitte gib die E-Mail-Adresse an, mit der du bestellt hast.' }, 400);
  if (nummer.length < 3) return json(req, { fehler: 'Bitte gib die Bestellnummer an (steht in deiner Bestellmail, z. B. CL-1001).' }, 400);
  if (umfang === 'teil' && artikel.length < 2) return json(req, { fehler: 'Welche Stücke möchtest du zurückgeben?' }, 400);

  let r: { id: string; eingang: string; nummer: string; bestellung_gefunden: boolean };
  try {
    r = await rpc('shop_widerruf_eintragen', { p: { name, email, nummer, umfang, artikel, nachricht } });
  } catch (e) {
    const m = (e as Error).message;
    if (m.includes('zu_viele')) {
      return json(req, { fehler: `Heute sind schon mehrere Widerrufe von dieser Adresse gekommen. Schreib uns bitte direkt an simon@clubludwig.app.` }, 429);
    }
    console.error('[shop/widerruf]', m);
    return json(req, { fehler: 'Das hat gerade nicht geklappt. Schreib uns bitte direkt an simon@clubludwig.app – auch das zählt als Widerruf.' }, 500);
  }

  try {
    const mail = widerrufMail({ name, email, nummer: r.nummer, umfang, artikel, nachricht, eingang: r.eingang });
    await sendMail({ to: email, ...mail });
  } catch (e) {
    // Der Widerruf ist eingegangen und gespeichert – die Seite zeigt Datum und Uhrzeit.
    console.error('[shop/widerruf] Mail:', (e as Error).message);
    return json(req, { eingang: r.eingang, nummer: r.nummer, mail: false });
  }
  return json(req, { eingang: r.eingang, nummer: r.nummer, mail: true });
}
