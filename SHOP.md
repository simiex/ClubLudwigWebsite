# Shop (clubludwig.app/shop)

Eigener Shop mit Stripe-Kasse für die Tapstitch-Produkte (Simon, 13.12.2026). Er ersetzt den
alten Shopify-Shop unter clubludwig.shop, den es nicht mehr gibt.

**Tapstitch hat keine offene Schnittstelle.** Tapstitch verbindet sich nur mit Shopify,
WooCommerce, BigCommerce und ähnlichen Systemen. Darum läuft eine Bestellung so:

1. Kundin legt Stücke in den Warenkorb und bezahlt in der Stripe-Kasse.
2. Stripe meldet die Zahlung an die Edge Function `shop` (Weg `stripe`). Die Bestellung landet in
   `shop_bestellungen` (Nummer `CL-1001` …), die Kundin bekommt die Bestellbestätigung mit AGB und
   Widerrufsbelehrung im Wortlaut, und du bekommst einen Push „Neue Bestellung 🛍️“.
3. Du gibst sie in Tapstitch auf. Adresse und Stücke kopierst du aus **/intern/#shop**, dann
   tippst du „In Tapstitch aufgegeben“.
4. Kommt die Sendungsnummer, trägst du sie ein und tippst „Versendet – Mail schicken“. Die Kundin
   bekommt die Versandmail.
5. Ist sie durch, „Weglegen“ – sie verschwindet aus der Liste, bleibt aber gespeichert
   (`shop_bestellungen.weggelegt_at`, `club_shop_bestellung_weglegen`,
   `supabase/migrations/20261217120000_shop_weglegen.sql`). „auch weggelegte“ zeigt sie wieder,
   „Zurückholen“ legt sie zurück. Weggelegte zählen nicht im roten Punkt am Reiter.

Erstattungen machst du in Stripe. Der Status in /intern folgt von selbst (Ereignis
`charge.refunded`).

## Wo was liegt

| Was | Datei |
| --- | --- |
| Produkte, Preise, Versand | `src/data/shop.json` (die **eine** Quelle) |
| Bilder | `public/shop/<produkt-id>/…` |
| Seiten | `src/pages/shop/` (Übersicht, Produkt, Danke, Widerrufen), `src/pages/agb/`, `src/pages/widerruf/`, `src/pages/versand/` |
| Warenkorb im Browser | `src/scripts/shop.ts`, Rechnungen in `src/lib/shop-rechnen.ts` |
| Kasse, Webhook, Widerruf, Intern | `supabase/functions/shop/` (Wege `kasse`, `stripe`, `widerruf`, `intern`), Gemeinsames in `supabase/functions/_shared/shop.ts` |
| Datenbank | `supabase/migrations/20261213120000_shop.sql` |
| Intern | `src/scripts/intern-shop.ts`, Reiter „Shop“ in `src/pages/intern/index.astro` |
| Live-Ansicht | `src/scripts/shop-puls.ts` (Puls im Shop), `worker/index.ts` (Cloudflare-Worker `/shop/puls`), `supabase/migrations/20261213190000_shop_live.sql`, `src/scripts/intern-live.ts` (Reiter „Live“), Karte `public/intern/live-karte.json` |

Der Server rechnet Preise nie aus dem, was der Browser schickt. Er liest den Katalog von
`https://clubludwig.app/shop/katalog.json`, also genau den Stand, der gerade live ist.
Preisrechnung und Versand stehen zweimal (`src/lib/shop-rechnen.ts` und
`supabase/functions/_shared/shop.ts`) – beide gleich halten.

Die Bestellmail holt AGB und Widerrufsbelehrung direkt von `/agb/` und `/widerruf/`
(`<article class="rechtstext">`, Überschriften und Absätze). Ändert sich dort ein Satz, steht er
in der nächsten Mail. Die Hülle beim Umbauen behalten.

## Produkt anlegen

1. Bilder nach `public/shop/<id>/` legen (z. B. die Mockups aus Tapstitch, quadratisch,
   mindestens 1200 px, JPG oder WebP). Je Farbe eigene Bilder gehen über `bilder_je`.
2. In `src/data/shop.json` unter `produkte` eintragen:

```json
{
  "id": "hoodie-siebengebirge",
  "name": "Hoodie Siebengebirge",
  "kurz": "Schwere Baumwolle, der Stempel auf der Brust.",
  "beschreibung": ["Erster Absatz.", "Zweiter Absatz."],
  "details": ["100 % Bio-Baumwolle, 350 g/m²", "Siebdruck vorne", "Unisex, fällt normal aus"],
  "preis": 5900,
  "aufpreis": { "XXL": 300 },
  "bilder": ["/shop/hoodie-siebengebirge/schwarz-1.jpg"],
  "bilder_je": {
    "Schwarz": ["/shop/hoodie-siebengebirge/schwarz-1.jpg", "/shop/hoodie-siebengebirge/schwarz-2.jpg"],
    "Natur": ["/shop/hoodie-siebengebirge/natur-1.jpg"]
  },
  "optionen": [
    { "name": "Farbe", "werte": ["Schwarz", "Natur"], "muster": { "Schwarz": "#1d1d1b", "Natur": "#efe8d8" } },
    { "name": "Größe", "werte": ["S", "M", "L", "XL", "XXL"] }
  ],
  "ausverkauft": ["XXL / Natur"],
  "groessen": { "kopf": ["Größe", "Brust (cm)", "Länge (cm)"], "zeilen": [["S", "52", "69"], ["M", "55", "72"]] },
  "neu": true,
  "tapstitch": "Unisex Heavy Hoodie – Siebengebirge"
}
```

- Preise in **Cent**, inkl. 19 % MwSt.
- `id` nur a–z, 0–9, Bindestrich. Daraus wird die Adresse `/shop/<id>/`. Später nicht mehr ändern
  (alte Warenkörbe und Links).
- `tapstitch` sieht nur du in /intern, nie die Kundschaft.
- Ausblenden ohne Löschen: `"aktiv": false`.
- Kaufbar, aber nicht in der Übersicht und der Sitemap: `"versteckt": true` (Produktseite mit noindex) – für Stücke,
  die es nur über einen eigenen Weg gibt. Ein Produkt lässt sich außerdem auf einer eigenen Seite verkaufen: Seite im
  `ShopLayout`, ein Element mit `data-produkt="<id>"` und den Knöpfen wie auf der Produktseite (Vorbild `/vollgas/`,
  Buttermütze-Hoodie).
- Noch nicht zu kaufen, nur anteasern: `"bald": { "titel": …, "text": …, "bild": … }` – in der Übersicht eine Karte ohne Name, Preis
  und Link (Stempel „Bald“), keine Produktseite, nicht im Katalog der Kasse (die Kasse lehnt es ab), nicht in der Sitemap; auf einer
  eigenen Seite wie `/vollgas/` steht statt der Kasse „Bald zu haben“. Bild neutral benennen (`/shop/bald/1.jpg`), sonst verrät der
  Dateiname das Stück. Zum Start den Eintrag `bald` löschen (Buttermütze-Hoodie seit 16.12.2026: verpixelt, bis Janines Video kommt).
- Nur auf Zeit: `"nur_bis": "Nur bis Ende Januar"` – Stempel auf der Karte in der Übersicht, Zeile unter dem Preis
  (Produktseite, `/vollgas/`). Nur ein Hinweis: verkauft wird, bis du das Stück mit `"aktiv": false` herausnimmst
  (Buttermütze-Hoodie: Ende Januar 2027).
- Ausverkauft: ein Wert (`"XXL"`) oder eine Kombination (`"XXL / Natur"`).
- `groessen_hinweis`: ein Satz unter der Größenwahl (z. B. „Fällt kurz aus – lieber eine Größe größer.“).
- Bilder werden im Shop im Hochformat 4:5 gezeigt und sonst seitlich beschnitten. Quadratische Mockups
  oben und unten im Hintergrund verlängern (so beim Logo Hoodie).

3. Versand oben in `versand`: `preis` und `frei_ab` (Cent, `null` = nie frei), Lieferzeit
   `tage_min`/`tage_max`, `laender` (ISO-Codes). Die Länder stehen dann von selbst in der Kasse,
   den AGB und auf „Versand & Zahlung“. Die Werte aus Tapstitch übernehmen (Produktionszeit plus
   Versand).
4. Pushen – Cloudflare baut, und Seiten, Katalog und Kasse sind auf dem neuen Stand.

## Live-Ansicht (/intern/#live)

Wie bei Shopify: wer gerade von wo im Shop ist, was im Warenkorb liegt, wer zur Kasse geht,
dazu die Zahlen von heute (Besuche, Aufrufe, Warenkörbe, Bestellungen, Umsatz, Quellen, Geräte).

- Jede offene Shopseite schickt alle 15 s einen Puls an `/shop/puls` – auch beim Verstecken
  der Seite sofort ein „weg“. Kein Cookie, keine IP; die Nummer gilt nur für diesen
  Seitenaufruf. Mit „Do Not Track“/„Global Privacy Control“ meldet die Seite nichts
  (so steht es in der Datenschutzerklärung).
- `/shop/puls` beantwortet der Worker `worker/index.ts` (in `wrangler.jsonc` über
  `run_worker_first`, alles andere bleibt statisch). Er legt Land/Region/Stadt und gerundete
  Koordinaten aus `request.cf` dazu und ruft `shop_puls` mit dem Publishable Key auf.
- `shop_puls` (anon, in `anon-zusperren.sql` der App freigegeben) bremst Fluten (300 neue
  Aufrufe je Minute, ein Puls je 5 s), schreibt in `shop_live`/`shop_live_ereignis`
  (unlogged, ohne Lese-Regeln). Lesen nur Admins über `club_shop_live()`. pg_cron
  `shop-live-aufraeumen` löscht nach 36 Std.
- „Diesen Browser im Shop nicht mitzählen“ im Reiter setzt einen Merker im Browser – auf
  jedem eigenen Gerät einmal /intern öffnen und den Haken setzen.
- Die Karte (Natural Earth) baut `scripts/live-karte.mjs` (Anleitung im Kopf der Datei). Neue
  Lieferländer dort in `LIEFER` eintragen und neu bauen.
- Der Ort ist ungefähr: Cloudflare schätzt ihn aus der IP, im Mobilfunk oft die Stadt des
  Netzbetreibers.

## Stripe einrichten (einmal)

Schlüssel nie in den Chat und nie ins Repo – nur in Supabase eintragen.

1. **Erst im Testmodus.** Stripe-Dashboard → Testmodus an.
2. **Schlüssel:** Entwickler → API-Schlüssel → Geheimschlüssel (`sk_test_…`). Supabase-Dashboard
   → Edge Functions → Secrets → `STRIPE_SECRET_KEY`.
3. **Webhook:** Entwickler → Webhooks → Endpunkt hinzufügen
   - URL: `https://glkugldixsgtiqwdjouj.supabase.co/functions/v1/shop/stripe`
   - Ereignisse: `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
     `checkout.session.async_payment_failed`, `charge.refunded`
   - Das Signatur-Secret (`whsec_…`) als `STRIPE_WEBHOOK_SECRET` in die Supabase-Secrets.
4. **Probekauf:** im Shop bestellen, Karte `4242 4242 4242 4242`, beliebiges Datum in der Zukunft,
   beliebige Prüfziffer. Erwartet: Mail mit „[TEST]“ im Betreff, Push „TEST · Neue Bestellung“,
   in /intern/#shop eine Bestellung mit dem Schild TEST.
5. **Live:** dasselbe im Live-Modus – Live-Geheimschlüssel (`sk_live_…`) und einen **neuen**
   Webhook-Endpunkt im Live-Modus anlegen, beide Secrets in Supabase ersetzen.
6. **Einstellungen bei Stripe:**
   - Öffentliche Angaben: Name „Club Ludwig“, Support-Mail, Abrechnungsbezeichnung (steht auf dem
     Kontoauszug).
   - Zahlungsarten: was in Einstellungen → Zahlungsarten an ist, zeigt die Kasse (Karte, Apple Pay,
     Google Pay, PayPal, Klarna, SEPA …). SEPA und Ähnliche sind „verzögert“: die Bestellung steht
     dann erst auf „Zahlung läuft“, Mail und Push kommen, wenn das Geld da ist.
   - Gutscheine: Produkte → Gutscheine → Aktionscode anlegen. Die Kasse hat ein Feld dafür.
   - Optional ein AGB-Häkchen in der Kasse: Einstellungen → Öffentliche Angaben →
     Nutzungsbedingungen `https://clubludwig.app/agb/` eintragen, dann in `shop.json`
     `"agb_haken": true`.

Fehlt `STRIPE_SECRET_KEY`, sagt die Kasse freundlich „Die Kasse öffnet in Kürze“. Der Shop lässt
sich also schon ansehen, bevor Stripe fertig ist.

## Produktsicherheit (GPSR)

Unter eigener Marke gilt Simon als Hersteller (VO (EU) 2023/988). Jede Produktseite zeigt deshalb unter „Produktsicherheit“
Hersteller mit Post- und Mailadresse (aus `src/config/site.ts`), die Artikelnummer `CL-<ID>` (Pflegehinweise stehen
direkt darüber unter Details). Tapstitch liefert an Simon, er verschickt selbst aus Deutschland (Simon, 13.12.2026) – Tapstitch bekommt keine Kundendaten,
Kundinnen zahlen keinen Zoll. Herstellerangabe am Paket: beim Verpacken einen Beileger bzw. Aufkleber mit Adresse dazulegen.

## Bevor der erste echte Verkauf läuft

Die Rechtstexte (AGB, Widerrufsbelehrung, Versand, Datenschutz-Abschnitt „Shop“) sind sorgfältige
Entwürfe, aber keine Rechtsberatung. Einmal gegenlesen lassen, besonders:

- **Bestellknopf:** Stripe beschriftet ihn mit „Bezahlen“. Das Gesetz verlangt eine eindeutige
  Beschriftung wie „zahlungspflichtig bestellen“ (§ 312j BGB). „Bezahlen“ gilt meist als
  ausreichend, ist aber nicht ausgeurteilt.
- **Tapstitch im Datenschutz:** erledigt – Tapstitch liefert an Simon und bekommt keine Kundendaten (13.12.2026).
- **Widerrufsfunktion** (seit 19.6.2026 Pflicht): `/shop/widerrufen/` mit sofortiger
  Eingangsbestätigung per Mail ist eingebaut.
- **Online-Streitbeilegung:** Die EU-Plattform ist seit Juli 2025 abgeschaltet. Die neuen Texte
  nennen sie nicht mehr, das Impressum seit 13.12.2026 auch nicht.
- Die USC-Partnerseite nennt noch clubludwig.shop als offizielle Webseite → auf
  `https://clubludwig.app` ändern.

## Zahlen

Die Shopseiten zählen still je Tag, Seite und Quelle (Instagram, App, sonst): Aufrufe (einmal je Sitzung und Seite),
„In den Warenkorb“ und „Zur Kasse“ – nur Zahlen, keine Person, kein Cookie (`club_shop_zaehlen`, `supabase/shop-zaehler.sql`
im App-Repo). Mit den Bestellungen zusammen: `select * from club_shop_bilanz(14);` (nur Admins/SQL). Links aus der App tragen
`?von=app`.

## Fehlersuche

- Supabase → Edge Functions → `shop` → Logs (Präfixe `[shop/kasse]`, `[shop/stripe]` …).
- Stripe → Entwickler → Webhooks → Endpunkt → Zustellungen. Bei 500 versucht Stripe es bis zu
  drei Tage lang erneut. Die Bestellung steht dann schon, nur die Mail fehlt noch.
  „Bestätigung senden“ in /intern schickt sie von Hand.
- Bestellnummern zählen ohne Lücken, auch wenn Stripe ein Ereignis doppelt schickt.
