/**
 * ============================================================================
 * shop – der Club-Ludwig-Shop am Server (Simon, 13.12.2026)
 * ============================================================================
 * Eine Function, vier Wege (…/functions/v1/shop/<weg>):
 *   kasse     Stripe-Kasse öffnen (Website, öffentlich)          kasse.ts
 *   stripe    Webhook von Stripe (prüft die Signatur)            stripe.ts
 *   widerruf  Widerrufsfunktion (Website, öffentlich)           widerruf.ts
 *   intern    Bestellungen bearbeiten (/intern, nur Admins)      intern.ts
 * verify_jwt ist aus – jeder Weg prüft selbst. Gemeinsames: ../_shared/shop.ts.
 * Anleitung: SHOP.md.
 * ============================================================================
 */
import { cors, json } from '../_shared/shop.ts';
import { intern } from './intern.ts';
import { kasse } from './kasse.ts';
import { webhook } from './stripe.ts';
import { widerruf } from './widerruf.ts';

const WEGE: Record<string, (req: Request) => Promise<Response>> = { kasse, stripe: webhook, widerruf, intern };

Deno.serve((req) => {
  const weg = new URL(req.url).pathname.replace(/\/+$/, '').split('/').pop() ?? '';
  const f = WEGE[weg];
  if (f) return f(req);
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
  return json(req, { fehler: 'Unbekannter Weg.' }, 404);
});
