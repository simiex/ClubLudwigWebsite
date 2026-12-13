/**
 * ============================================================================
 * shop/stripe – Webhook von Stripe (Simon, 13.12.2026)
 * ============================================================================
 * Endpunkt in Stripe: https://glkugldixsgtiqwdjouj.supabase.co/functions/v1/shop/stripe
 * Ereignisse: checkout.session.completed, checkout.session.async_payment_succeeded,
 *             checkout.session.async_payment_failed, charge.refunded
 *
 * Legt die Bestellung an (shop_bestellung_melden – doppelte und vertauschte
 * Ereignisse schaden nicht), schickt beim ersten „bezahlt“ die Bestätigung.
 * Den Push an Simon schreibt ein Auslöser in der Datenbank.
 * Scheitert die Mail, antwortet die Function mit 500 – dann versucht Stripe es
 * später noch einmal (die Bestellung steht schon, die Nummer bleibt).
 * ============================================================================
 */
import { sendMail } from '../_shared/mailer.ts';
import {
  QUELLE,
  STRIPE_KEY,
  STRIPE_WEBHOOK_SECRET,
  type Adresse,
  type Bestellung,
  type Posten,
  bestaetigungsMail,
  katalogLaden,
  rpc,
  signaturPruefen,
  stripe,
} from '../_shared/shop.ts';

type Session = {
  id: string;
  livemode: boolean;
  payment_status: 'paid' | 'unpaid' | 'no_payment_required';
  payment_intent: string | null;
  amount_subtotal: number | null;
  amount_total: number | null;
  currency: string | null;
  metadata: Record<string, string> | null;
  total_details?: { amount_discount?: number; amount_shipping?: number } | null;
  customer_details?: { email?: string | null; name?: string | null; phone?: string | null } | null;
  shipping_details?: { name?: string | null; address?: Adresse | null } | null;
  collected_information?: { shipping_details?: { name?: string | null; address?: Adresse | null } | null } | null;
  shipping_cost?: { amount_total?: number } | null;
};

type LineItem = {
  description: string;
  quantity: number;
  amount_subtotal: number;
  price: { unit_amount: number | null; product: { name: string; description?: string | null; metadata?: Record<string, string> } | string };
};

const antwort = (status: number, text: string) => new Response(text, { status });

export async function webhook(req: Request): Promise<Response> {
  if (req.method !== 'POST') return antwort(405, 'Nur POST');
  const roh = await req.text();
  if (!(await signaturPruefen(roh, req.headers.get('Stripe-Signature'), STRIPE_WEBHOOK_SECRET))) {
    return antwort(400, 'Signatur passt nicht');
  }
  const ereignis = JSON.parse(roh) as { type: string; data: { object: Record<string, unknown> } };

  try {
    switch (ereignis.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded':
      case 'checkout.session.async_payment_failed':
        return await sessionMelden(ereignis.type, ereignis.data.object as unknown as Session);
      case 'charge.refunded': {
        const c = ereignis.data.object as { payment_intent?: string; amount?: number; amount_refunded?: number; refunded?: boolean };
        if (c.payment_intent) {
          await rpc('shop_bestellung_erstattet', {
            p_payment_intent: c.payment_intent,
            p_erstattet_cent: c.amount_refunded ?? 0,
            p_voll: !!c.refunded,
          });
        }
        return antwort(200, 'ok');
      }
      default:
        return antwort(200, 'egal');
    }
  } catch (e) {
    console.error('[shop/stripe]', ereignis.type, (e as Error).message);
    return antwort(500, 'Fehler');
  }
}

async function sessionMelden(art: string, s: Session): Promise<Response> {
  if (s.metadata?.quelle !== QUELLE) return antwort(200, 'nicht aus dem Shop');
  if (!STRIPE_KEY) throw new Error('STRIPE_SECRET_KEY fehlt');

  const status =
    art === 'checkout.session.async_payment_failed'
      ? 'fehlgeschlagen'
      : art === 'checkout.session.async_payment_succeeded' || s.payment_status !== 'unpaid'
        ? 'bezahlt'
        : 'wartet';

  const [zeilen, katalog] = await Promise.all([
    stripe<{ data: LineItem[] }>('GET', `checkout/sessions/${s.id}/line_items?limit=100&expand[]=data.price.product`),
    katalogLaden().catch(() => null),
  ]);
  const artikel: Posten[] = zeilen.data.map((z) => {
    const prod = typeof z.price.product === 'object' ? z.price.product : null;
    const id = prod?.metadata?.id ?? null;
    return {
      name: prod?.name ?? z.description,
      variante: prod?.metadata?.variante || prod?.description || null,
      id,
      tapstitch: katalog?.produkte.find((p) => p.id === id)?.tapstitch ?? null,
      menge: z.quantity,
      einzel_cent: z.price.unit_amount ?? Math.round(z.amount_subtotal / Math.max(1, z.quantity)),
      summe_cent: z.amount_subtotal,
    };
  });

  const versand = s.collected_information?.shipping_details ?? s.shipping_details ?? null;
  const adresse: Adresse | null = versand?.address ? { name: versand.name ?? null, ...versand.address } : null;
  const kunde = s.customer_details ?? {};

  const r = await rpc<{ id: string; nummer: string; status: string; mail_noetig: boolean }>('shop_bestellung_melden', {
    p: {
      session: s.id,
      payment_intent: s.payment_intent,
      livemode: s.livemode,
      status,
      email: kunde.email ?? null,
      name: versand?.name ?? kunde.name ?? null,
      telefon: kunde.phone ?? null,
      adresse,
      artikel,
      zwischensumme_cent: s.amount_subtotal,
      versand_cent: s.total_details?.amount_shipping ?? s.shipping_cost?.amount_total ?? 0,
      rabatt_cent: s.total_details?.amount_discount ?? 0,
      summe_cent: s.amount_total,
      waehrung: s.currency ?? 'eur',
    },
  });

  if (r.mail_noetig && kunde.email && katalog) {
    const b: Bestellung = {
      id: r.id,
      nummer: r.nummer,
      email: kunde.email,
      name: versand?.name ?? kunde.name ?? null,
      adresse,
      artikel,
      zwischensumme_cent: s.amount_subtotal,
      versand_cent: s.total_details?.amount_shipping ?? 0,
      rabatt_cent: s.total_details?.amount_discount ?? 0,
      summe_cent: s.amount_total,
      bezahlt_at: new Date().toISOString(),
      livemode: s.livemode,
    };
    const mail = await bestaetigungsMail(b, katalog);
    await sendMail({ to: kunde.email, ...mail });
    await rpc('shop_bestellung_mail_vermerken', { p_id: r.id, p_art: 'bestaetigung' });
  } else if (r.mail_noetig && kunde.email) {
    // Ohne Katalog (Website nicht erreichbar) lieber später noch einmal.
    throw new Error('Katalog für die Mail nicht erreichbar');
  } else if (r.mail_noetig) {
    console.error('[shop/stripe] Keine E-Mail-Adresse in der Session', r.nummer);
  }
  return antwort(200, `${r.nummer} ${r.status}`);
}
