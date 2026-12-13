/**
 * ============================================================================
 * shop/intern – Bestellungen bearbeiten aus /intern/#shop (Simon, 13.12.2026)
 * ============================================================================
 * Nur mit der Anmeldung eines Admins (Bearer-Token der Sitzung): Die Datenbank
 * prüft is_club_admin() selbst in club_shop_bestellung_setzen.
 *
 * POST { aktion: 'setzen', id, status?, tapstitch?, sendung?, notiz?, mail? }
 *   – „versendet“ schickt die Versandmail mit der Sendungsnummer (einmal;
 *     mail: false lässt sie weg).
 * POST { aktion: 'bestaetigung', id }  – Bestellbestätigung noch einmal senden.
 *   →  { bestellung, mail: 'gesendet' | 'keine' | 'fehler' }
 * ============================================================================
 */
import { sendMail } from '../_shared/mailer.ts';
import { type Bestellung, bestaetigungsMail, cors, json, katalogLaden, rpc, versandMail } from '../_shared/shop.ts';

type Zeile = Bestellung & { status: string; versand_mail_at: string | null; mail_at: string | null };

export async function intern(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { fehler: 'Nur POST.' }, 405);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json(req, { fehler: 'Nicht angemeldet.' }, 401);

  let b: { aktion?: string; id?: string; status?: string; tapstitch?: string; sendung?: string; notiz?: string | null; mail?: boolean };
  try {
    b = await req.json();
  } catch {
    return json(req, { fehler: 'Ungültige Anfrage.' }, 400);
  }
  if (!b.id || !/^[0-9a-f-]{36}$/i.test(b.id)) return json(req, { fehler: 'Bestellung fehlt.' }, 400);

  // Als die angemeldete Person – die Datenbank lehnt alle außer Admins ab.
  let zeile: Zeile;
  try {
    zeile = await rpc<Zeile>(
      'club_shop_bestellung_setzen',
      b.aktion === 'setzen'
        ? {
            p_id: b.id,
            p_status: b.status ?? null,
            p_tapstitch: b.tapstitch ?? null,
            p_sendung: b.sendung ?? null,
            p_notiz: b.notiz === undefined ? null : (b.notiz ?? ''),
          }
        : { p_id: b.id },
      token,
    );
  } catch (e) {
    const m = (e as Error).message;
    console.error('[shop/intern]', m);
    return json(req, { fehler: m.includes('Nicht berechtigt') ? 'Nur für Admins.' : 'Speichern hat nicht geklappt.' }, m.includes('Nicht berechtigt') ? 403 : 500);
  }

  let mail: 'gesendet' | 'keine' | 'fehler' = 'keine';
  try {
    if (b.aktion === 'setzen' && b.status === 'versendet' && b.mail !== false && !zeile.versand_mail_at && zeile.email) {
      await sendMail({ to: zeile.email, ...versandMail(zeile) });
      await rpc('shop_bestellung_mail_vermerken', { p_id: zeile.id, p_art: 'versand' });
      zeile.versand_mail_at = new Date().toISOString();
      mail = 'gesendet';
    } else if (b.aktion === 'bestaetigung' && zeile.email) {
      await sendMail({ to: zeile.email, ...(await bestaetigungsMail(zeile, await katalogLaden())) });
      await rpc('shop_bestellung_mail_vermerken', { p_id: zeile.id, p_art: 'bestaetigung' });
      zeile.mail_at = zeile.mail_at ?? new Date().toISOString();
      mail = 'gesendet';
    }
  } catch (e) {
    console.error('[shop/intern] Mail:', (e as Error).message);
    mail = 'fehler';
  }
  return json(req, { bestellung: zeile, mail });
}
