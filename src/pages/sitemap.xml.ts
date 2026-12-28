/**
 * sitemap.xml – die Seiten, die Google finden soll.
 *
 * Bewusst nur die aktuellen Seiten im Marschpass-Design und die Pflichtseiten,
 * nicht die alten Neon-Seiten (Touren, Standorte …), die noch im Projekt liegen.
 * Neue Seite, die gefunden werden soll? Hier eintragen.
 */
import type { APIRoute } from 'astro';
import { REGIONEN, hatTerminSeite, loadKalender, terminPfad } from '../lib/kalender';
import { produkte } from '../lib/shop';
import { ARTIKEL } from '../lib/wiki';
import { ARTIKEL as BLOG, blogPfad } from '../lib/blog';

export const GET: APIRoute = async ({ site }) => {
  const termine = (await loadKalender()).filter(hatTerminSeite);
  const heute = new Date().toISOString().slice(0, 10);
  const seiten: { pfad: string; prio: string; freq: string; geaendert?: string }[] = [
    { pfad: '/', prio: '1.0', freq: 'weekly' },
    { pfad: '/maersche/', prio: '0.9', freq: 'daily' },
    ...REGIONEN.map((r) => ({ pfad: `/maersche/${r.slug}/`, prio: '0.8', freq: 'weekly' })),
    // Eine Seite je kommendem Termin – für Suchen nach dem Namen des Marschs.
    ...termine.map((m) => ({ pfad: terminPfad(m), prio: '0.6', freq: 'weekly' })),
    { pfad: '/shop/', prio: '0.8', freq: 'weekly' },
    ...produkte.filter((p) => !p.versteckt).map((p) => ({ pfad: `/shop/${p.id}/`, prio: '0.7', freq: 'weekly' })),
    // Club-Wiki: Hauptseite und jeder Artikel (src/wiki/*.md).
    { pfad: '/wiki/', prio: '0.8', freq: 'weekly' },
    ...ARTIKEL.map((a) => ({ pfad: `/wiki/${a.slug}/`, prio: '0.6', freq: 'monthly' })),
    // Blog: nur Erschienenes, mit echtem Datum (Entwürfe nie – die liegen unter /blog/entwurf/).
    ...(BLOG.length > 0 ? [{ pfad: '/blog/', prio: '0.8', freq: 'weekly', geaendert: BLOG[0].geaendert ?? BLOG[0].datum }] : []),
    ...BLOG.map((a) => ({ pfad: blogPfad(a), prio: '0.7', freq: 'monthly', geaendert: a.geaendert ?? a.datum })),
    // Handy-Hintergründe aus dem Januar-Trailer (28.12.2026).
    { pfad: '/hintergruende/', prio: '0.6', freq: 'monthly' },
    // Alte Neon-Seite, aber die einzige zu „Wandern in Bonn“ – im Fuß verlinkt, soll gefunden werden.
    { pfad: '/wandern-bonn/', prio: '0.7', freq: 'monthly' },
    { pfad: '/impressum/', prio: '0.2', freq: 'yearly' },
    { pfad: '/datenschutz/', prio: '0.2', freq: 'monthly' },
    { pfad: '/nutzungsbedingungen/', prio: '0.2', freq: 'monthly' },
    { pfad: '/agb/', prio: '0.2', freq: 'yearly' },
    { pfad: '/widerruf/', prio: '0.2', freq: 'yearly' },
    { pfad: '/versand/', prio: '0.2', freq: 'monthly' },
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${seiten
  .map(
    (s) =>
      `  <url><loc>${new URL(s.pfad, site).href}</loc><lastmod>${s.geaendert ?? heute}</lastmod><changefreq>${s.freq}</changefreq><priority>${s.prio}</priority></url>`,
  )
  .join('\n')}
</urlset>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
