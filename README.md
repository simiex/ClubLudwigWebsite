# Club Ludwig – Website

Website des Club Ludwig, dem offenen Hiking Club aus Bonn.
Gebaut mit [Astro](https://astro.build) als statische Seite, Animationen mit GSAP + ScrollTrigger.

## Lokaler Start

Voraussetzung: Node.js ≥ 20

```bash
npm install     # Abhängigkeiten installieren
npm run dev     # Dev-Server auf http://localhost:4321
```

Weitere Befehle:

```bash
npm run build     # Produktions-Build nach ./dist
npm run preview   # Build lokal testen
npm run check     # Typprüfung (astro check)
```

## Shop

Produkte, Stripe und Bestellungen: **[SHOP.md](SHOP.md)**.

## Eventdaten pflegen

Alle Wanderungen stehen in **`src/data/events.json`**. Die Website zeigt automatisch das
nächste zukünftige Event als „Nächste Wanderung“ auf der Startseite; `/touren` listet alle
kommenden Events.

Ein Event hat folgende Felder:

| Feld                 | Beispiel                          |
| -------------------- | --------------------------------- |
| `id`                 | `"siebengebirge-classic-2026-08"` |
| `title`              | `"Siebengebirge Classic"`         |
| `date`               | `"2026-08-09"` (ISO-Format)       |
| `time`               | `"09:30"`                         |
| `meetingPoint`       | `"Bonn Hbf"`                      |
| `distance`           | `"14 km"`                         |
| `elevation`          | `"480 hm"`                        |
| `duration`           | `"ca. 4,5 h"`                     |
| `terrain`            | `"Waldpfade, Anstiege"`           |
| `difficulty`         | `"Moderat"`                       |
| `fitness`            | `"Grundkondition"`                |
| `cost`               | `"Kostenlos"`                     |
| `dogsAllowed`        | `"Ja, angeleint"`                 |
| `registrationStatus` | `"Anmeldung offen"`               |
| `description`        | Freitext                          |
| `registrationLink`   | URL oder `mailto:`-Link           |

**Wichtig:** Die Seite ist statisch – „nächstes Event“ wird zum **Build-Zeitpunkt** berechnet.
Nach dem Eintragen neuer Events einmal neu deployen (bei Cloudflare Pages genügt ein Git-Push).
Optional lässt sich in Cloudflare ein regelmäßiger Build (Deploy Hook + Cron) einrichten, damit
abgelaufene Events automatisch verschwinden.

## Projektstruktur

```
public/
  assets/            Logos (weiß für dunkle, dunkel für helle Flächen), OG-Image
  favicon.svg        Favicon-Platzhalter (Sonnen-Mark)
src/
  components/        Header, Hero, Principles, FeaturedEvent, Regions,
                     Community, Manifest, FinalCta, Footer
  data/events.json   Eventdaten (einzige Datei, die für neue Touren angefasst werden muss)
  layouts/           BaseLayout (SEO/OG/Meta), LegalLayout
  lib/events.ts      Event-Typen, Sortierung, Datumsformatierung
  pages/             index, touren/, impressum, datenschutz, 404
  scripts/           GSAP-/ScrollTrigger-Animationen der Startseite
  styles/global.css  Design-Tokens (Farben, Typo) & Basis-Styles
_prototype/          Entpackter Design-Export (nur Referenz, nicht Teil des Builds)
```

## App-Log pflegen (`/neu/`)

Die Seite **clubludwig.app/neu/** zeigt, was in der Club Ludwig App neu ist, was als
Nächstes kommt und ab und zu einen kleinen Leak. Die Einträge stehen in
**`src/data/app-log.json`**:

```json
{
  "date": "2026-10-05",
  "kind": "leak",
  "title": "Es wird gruselig",
  "text": "Ende Oktober taucht etwas Orangefarbenes in euren Profilen auf."
}
```

| `kind` | Wo es erscheint                                   |
| ------ | ------------------------------------------------- |
| `neu`  | „Log" – ist in der App angekommen                 |
| `bald` | „Ausblick" – fest geplant                         |
| `leak` | „Ausblick" – Vorgeschmack, gern vage              |

Optional bekommt ein Eintrag Bilder aus der App – kurze Loops, die von selbst laufen:

```json
"media": [
  {
    "src": "/assets/app-log/halloween.mp4",
    "webm": "/assets/app-log/halloween.webm",
    "poster": "/assets/app-log/halloween.webp",
    "alt": "Halloween-Rahmen mit Kürbislaterne"
  }
]
```

Die Dateien liegen in `public/assets/app-log/`. Ein Loop ist ein stummes MP4 (H.264, ein paar
Sekunden), optional daneben dasselbe als WebM (VP9) für Browser ohne H.264; das Standbild ein WebP vom ersten Bild – es erscheint beim Laden und für alle, die
reduzierte Bewegung eingestellt haben. Ein Medium steht allein und mittig, mehrere nebeneinander.

Sortiert wird nach Datum, neuestes zuerst. Ist ein `bald` oder `leak` erschienen, den
Eintrag auf `neu` umstellen (und Datum anpassen). Leere Bereiche werden ausgeblendet.
Nach dem Ändern pushen – Cloudflare baut die Seite neu.

## Marschkalender (`/maersche/`) und Google

Der Marschkalender steht im Marschpass-Design wie die Startseite und soll über
Suchen wie „Märsche in meiner Nähe“ oder „Wanderevents NRW“ Leute zur App bringen.

- **`/maersche/`** – alle Termine, Kacheln je Bundesland, Filter, App-Werbung, FAQ.
- **`/maersche/<region>/`** – eine Seite je Bundesland plus Österreich und Schweiz
  (`REGIONEN` in `src/lib/kalender.ts`), mit den Terminen dort und in den Nachbarregionen.
  Die Seiten bleiben auch ohne Termin stehen, damit sie nicht aus dem Index fallen.
- Für Google: schema.org-`Event` je Termin, `BreadcrumbList`, `FAQPage`; dazu
  `/sitemap.xml` und `/robots.txt` (`src/pages/sitemap.xml.ts`, `robots.txt.ts`).
- Kopf, Fuß und Fahrkarten teilen sich Startseite und Kalender:
  `src/layouts/MarschpassLayout.astro`, `src/components/marschpass/`.

Die Termine kommen wie bisher aus Supabase (`marches`), Rückfall `src/data/marches.json`.
Nach dem Livegang die Sitemap einmal in der Google Search Console einreichen.

## Animationen

Implementiert in `src/scripts/home-animations.ts` mit `gsap.matchMedia()`:

- **Desktop (≥ 900px, ohne `prefers-reduced-motion`):** Hero-Pinning mit Morph des
  Hero-Mediums in das Sticky-Panel der Club-Sektion, Crossfades der Medienpanels,
  dezente Parallax-Effekte.
- **Alle Geräte (ohne `prefers-reduced-motion`):** einmalige Text-Reveals.
- **Mobil:** kein Pinning, kein Morph, kein Parallax – der Hero ist ein normaler Screen.
- **`prefers-reduced-motion: reduce`:** keinerlei Scroll-Animationen.

## Deployment auf Cloudflare

Zwei gleichwertige Wege – je nachdem, welchen Flow das Cloudflare-Dashboard anbietet:

**Workers-Flow (neuer Standard-Flow, nutzt `wrangler.jsonc`):**

1. **Workers & Pages → Create → Import a repository** und das Repo verbinden.
2. Einstellungen:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
   - „Builds for non-production branches“ aktiviert lassen → jeder PR bekommt
     automatisch eine Preview-URL.
3. Deployen. Die statische Auslieferung aus `dist/` ist in `wrangler.jsonc` konfiguriert.

**Klassischer Pages-Flow:**

1. **Workers & Pages → Create → Pages → Connect to Git**.
2. Build-Einstellungen:
   - **Framework preset:** Astro
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Deployen – fertig. Jeder Push auf den Produktionsbranch löst einen neuen Build aus.

Nach dem Livegang die finale Domain in `astro.config.mjs` (`site`) eintragen, damit
Canonical- und Open-Graph-URLs stimmen.

## Offene Platzhalter vor dem Livegang

- Fotos/Videos: alle Medienflächen sind Farbverlaufs-Platzhalter (Hero-Video, Club-Panels,
  Regionen, Community, Manifest).
- Mitglieder-/Kilometer-Statistiken im Hero.
- Instagram-/Strava-Links zeigen auf die generischen Startseiten.
- Partner-Liste („Lokale Partner · Platzhalter“).
- Impressum & Datenschutz: `[Vorname Nachname]` etc. ausfüllen und rechtlich prüfen.
- Favicon & OG-Image sind generierte Platzhalter.

## Newsletter

Der wöchentliche „Wochenmarsch" (Anmeldung, Double Opt-in, Cron-Versand) ist in
**[NEWSLETTER.md](NEWSLETTER.md)** beschrieben – inklusive Einrichtung von
Resend, Secrets und Testbefehlen.
