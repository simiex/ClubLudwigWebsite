/**
 * Cloudflare Worker vor der statischen Website (Simon, 13.12.2026).
 *
 * Er läuft nur für /shop/puls (`run_worker_first` in wrangler.jsonc). Alles andere
 * liefert Cloudflare wie bisher direkt aus dist/ aus – auch die 404-Seite.
 *
 * /shop/puls – Puls der Shop-Live-Ansicht (/intern/#live): Die Shopseiten melden
 * alle 15 s, dass sie offen sind (src/scripts/shop.ts). Der Worker legt den
 * ungefähren Ort dazu, den Cloudflare ohnehin aus der Verbindung kennt (request.cf:
 * Land, Stadt, Region, Koordinaten auf zwei Stellen gerundet), und das Gerät
 * (mobil/tablet/desktop aus dem User-Agent). Die IP-Adresse gibt er nicht weiter,
 * gespeichert wird sie nirgends. Weiter geht es an shop_puls() (Website-Repo
 * supabase/migrations/20261213190000_shop_live.sql) mit dem öffentlichen Schlüssel.
 * Antwortet immer sofort mit 204; Bots zählen nicht.
 */

type Env = { ASSETS: { fetch: (req: Request) => Promise<Response> } };
type Ctx = { waitUntil: (p: Promise<unknown>) => void };

const SUPABASE_URL = 'https://glkugldixsgtiqwdjouj.supabase.co';
// Öffentlicher Schlüssel (steht auch in src/lib/supabase.ts) – kein Geheimnis.
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_3qcl4FGcXKcET-GbXb2uqA_UBeAg0r9';
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|monitor|curl|wget|python|okhttp/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default {
  async fetch(req: Request, env: Env, ctx: Ctx): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/shop/puls') return puls(req, url, ctx);
    return env.ASSETS.fetch(req);
  },
};

function geraet(ua: string): 'mobil' | 'tablet' | 'desktop' {
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet';
  if (/Mobi|iPhone|Android/i.test(ua)) return 'mobil';
  return 'desktop';
}

async function puls(req: Request, url: URL, ctx: Ctx): Promise<Response> {
  const fertig = new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  const ua = req.headers.get('user-agent') ?? '';
  if (!ua || BOT.test(ua)) return fertig;
  const herkunft = req.headers.get('origin');
  if (herkunft && herkunft !== url.origin) return fertig;

  let b: Record<string, unknown>;
  try {
    const roh = await req.text();
    if (roh.length > 1500) return fertig;
    b = JSON.parse(roh);
  } catch {
    return fertig;
  }
  if (!b || typeof b !== 'object' || !UUID.test(String(b.id)) || typeof b.seite !== 'string') return fertig;

  const cf = ((req as unknown as { cf?: Record<string, unknown> }).cf ?? {}) as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const zahl = (v: unknown, stellen: number) => {
    const n = Number(v);
    return v != null && Number.isFinite(n) ? Math.round(n * 10 ** stellen) / 10 ** stellen : null;
  };
  const p = {
    id: String(b.id),
    seite: b.seite.slice(0, 120),
    stueck: zahl(b.stueck, 0) ?? 0,
    cent: zahl(b.cent, 0) ?? 0,
    weg: b.weg === true,
    kasse: b.kasse === true,
    neu: b.neu === true,
    quelle: text(b.quelle, 40),
    land: text(cf.country, 2),
    stadt: text(cf.city, 60),
    region: text(cf.region, 60),
    lat: zahl(cf.latitude, 2),
    lon: zahl(cf.longitude, 2),
    geraet: geraet(ua),
  };
  ctx.waitUntil(
    fetch(`${SUPABASE_URL}/rest/v1/rpc/shop_puls`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p }),
    }).catch(() => undefined),
  );
  return fertig;
}
