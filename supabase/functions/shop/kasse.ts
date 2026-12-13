/**
 * ============================================================================
 * shop/kasse – öffnet die Stripe-Kasse (Simon, 13.12.2026)
 * ============================================================================
 * POST { artikel: [{ id, wahl: { Größe: "M", … }, menge }] }  →  { url }
 *
 * Preise rechnet nur der Server, aus dem Katalog der Website
 * (/shop/katalog.json) – was der Browser schickt, ist nur die Auswahl.
 * Die Rechnung steht gleich in src/lib/shop-rechnen.ts.
 * ============================================================================
 */
import { SITE_URL } from '../_shared/config.ts';
import {
  QUELLE,
  STRIPE_KEY,
  bildFuer,
  cors,
  istAusverkauft,
  json,
  katalogLaden,
  preisFuer,
  stripe,
  varianteText,
  wahlBereinigen,
} from '../_shared/shop.ts';

const MAX_MENGE = 10;
const MAX_POSTEN = 20;

export async function kasse(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { fehler: 'Nur POST.' }, 405);

  if (!STRIPE_KEY) {
    return json(req, { fehler: 'Die Kasse öffnet in Kürze – versuch es bald noch einmal.' }, 503);
  }

  let body: { artikel?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(req, { fehler: 'Der Warenkorb kam nicht richtig an.' }, 400);
  }
  const roh = Array.isArray(body.artikel) ? body.artikel.slice(0, MAX_POSTEN) : [];
  if (roh.length === 0) return json(req, { fehler: 'Dein Warenkorb ist leer.' }, 400);

  let katalog;
  try {
    katalog = await katalogLaden();
  } catch (e) {
    console.error('[shop/kasse] Katalog:', (e as Error).message);
    return json(req, { fehler: 'Die Kasse ist gerade nicht erreichbar. Versuch es gleich noch einmal.' }, 502);
  }

  // Gleiche Stücke zusammenlegen, alles gegen den Katalog prüfen.
  const posten = new Map<string, { p: (typeof katalog.produkte)[number]; wahl: Record<string, string>; menge: number }>();
  for (const x of roh as { id?: unknown; wahl?: unknown; menge?: unknown }[]) {
    const p = katalog.produkte.find((q) => q.id === x?.id && q.aktiv !== false);
    if (!p) return json(req, { fehler: 'Ein Stück aus deinem Warenkorb gibt es nicht mehr. Lade die Seite neu.' }, 409);
    const wahl = wahlBereinigen(p, x.wahl);
    if (!wahl) return json(req, { fehler: `Bei „${p.name}“ fehlt eine Auswahl. Lade die Seite neu.` }, 409);
    if (istAusverkauft(p, wahl)) {
      const v = varianteText(p, wahl);
      return json(req, { fehler: `„${p.name}${v ? ` · ${v}` : ''}“ ist gerade ausverkauft.` }, 409);
    }
    const menge = Math.floor(Number(x.menge));
    if (!Number.isFinite(menge) || menge < 1) continue;
    const schluessel = `${p.id}|${JSON.stringify(wahl)}`;
    const da = posten.get(schluessel);
    posten.set(schluessel, { p, wahl, menge: Math.min(MAX_MENGE, (da?.menge ?? 0) + menge) });
  }
  if (posten.size === 0) return json(req, { fehler: 'Dein Warenkorb ist leer.' }, 400);

  const liste = [...posten.values()];
  const zwischen = liste.reduce((s, x) => s + preisFuer(x.p, x.wahl) * x.menge, 0);
  const v = katalog.versand;
  const versand = v.frei_ab != null && zwischen >= v.frei_ab ? 0 : v.preis;

  const zeilen = liste.map(({ p, wahl, menge }) => {
    const variante = varianteText(p, wahl);
    const bild = bildFuer(p, wahl);
    return {
      quantity: menge,
      price_data: {
        currency: 'eur',
        unit_amount: preisFuer(p, wahl),
        product_data: {
          name: p.name,
          ...(variante ? { description: variante } : {}),
          ...(bild ? { images: [new URL(encodeURI(bild), SITE_URL).href] } : {}),
          metadata: { id: p.id, variante },
        },
      },
    };
  });

  try {
    const session = await stripe<{ url: string }>('POST', 'checkout/sessions', {
      mode: 'payment',
      locale: 'de',
      submit_type: 'pay',
      line_items: zeilen,
      shipping_address_collection: { allowed_countries: v.laender },
      shipping_options: [
        {
          shipping_rate_data: {
            type: 'fixed_amount',
            display_name: versand === 0 ? `${v.name} – kostenlos` : v.name,
            fixed_amount: { amount: versand, currency: 'eur' },
            delivery_estimate: {
              minimum: { unit: 'business_day', value: v.tage_min },
              maximum: { unit: 'business_day', value: v.tage_max },
            },
          },
        },
      ],
      allow_promotion_codes: true,
      billing_address_collection: 'auto',
      phone_number_collection: { enabled: katalog.telefon },
      ...(katalog.agb_haken ? { consent_collection: { terms_of_service: 'required' } } : {}),
      custom_text: {
        submit: {
          message:
            `Mit „Bezahlen“ bestellst du zahlungspflichtig. Es gelten unsere AGB (${SITE_URL}/agb/) und die Widerrufsbelehrung (${SITE_URL}/widerruf/). ` +
            'Jedes Stück wird erst nach deiner Bestellung für dich gefertigt.',
        },
      },
      success_url: `${SITE_URL}/shop/danke/?b={CHECKOUT_SESSION_ID}`,
      cancel_url: `${SITE_URL}/shop/`,
      metadata: { quelle: QUELLE },
      payment_intent_data: { metadata: { quelle: QUELLE } },
    });
    return json(req, { url: session.url });
  } catch (e) {
    console.error('[shop/kasse] Stripe:', (e as Error).message);
    return json(req, { fehler: 'Die Kasse ließ sich gerade nicht öffnen. Versuch es gleich noch einmal.' }, 502);
  }
}
