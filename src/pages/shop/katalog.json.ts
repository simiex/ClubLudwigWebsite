/**
 * /shop/katalog.json – der Katalog für die Edge Function `shop` (Weg kasse)
 * (Preise, Optionen, Versand). Gebaut aus src/data/shop.json; der Server
 * rechnet die Kasse nur hieraus, nie aus dem, was der Browser schickt.
 */
import { katalog, produkte } from '../../lib/shop';

export function GET() {
  const { produkte: _alle, ...rest } = katalog;
  return new Response(JSON.stringify({ ...rest, produkte }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
