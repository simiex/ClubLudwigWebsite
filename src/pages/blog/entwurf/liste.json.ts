/**
 * Liste für /intern/#blog: Entwürfe zum Freigeben und was schon erschienen ist.
 * Liegt unter /blog/entwurf/ (robots.txt sperrt den Pfad) – der Inhalt steht ohnehin im öffentlichen Repo.
 */
import type { APIRoute } from 'astro';
import { ARTIKEL, ENTWUERFE, blogPfad, rubrikVon } from '../../../lib/blog';

export const GET: APIRoute = () => {
  const zeile = (a: (typeof ARTIKEL)[number]) => ({
    slug: a.slug,
    titel: a.titel,
    kurz: a.kurz,
    datum: a.datum,
    rubrik: rubrikVon(a.rubrik).name,
    suchbegriff: a.suchbegriff ?? null,
    minuten: a.minuten,
    pfad: blogPfad(a),
  });
  return new Response(JSON.stringify({ entwuerfe: ENTWUERFE.map(zeile), erschienen: ARTIKEL.map(zeile) }), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
};
