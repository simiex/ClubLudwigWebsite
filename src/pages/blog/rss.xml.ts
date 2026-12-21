/** RSS des Blogs – für Feedreader und damit neue Artikel schneller gefunden werden. */
import type { APIRoute } from 'astro';
import { ARTIKEL, blogPfad } from '../../lib/blog';

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const GET: APIRoute = ({ site }) => {
  const items = ARTIKEL.slice(0, 30)
    .map((a) => {
      const url = new URL(blogPfad(a), site).href;
      return `    <item>
      <title>${esc(a.titel)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(`${a.datum}T08:00:00Z`).toUTCString()}</pubDate>
      <description>${esc(a.kurz)}</description>
    </item>`;
    })
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Club Ludwig – Blog</title>
    <link>${new URL('/blog/', site).href}</link>
    <atom:link href="${new URL('/blog/rss.xml', site).href}" rel="self" type="application/rss+xml" />
    <description>Märsche, Langstrecke und Schritte – aus dem Club Ludwig.</description>
    <language>de-DE</language>
${items}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
};
