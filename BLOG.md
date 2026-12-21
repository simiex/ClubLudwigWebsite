# Blog – so läuft er

Simon, 21.12.2026: „Blogposts bei der Google Search Console … Können wir sowas für Club Ludwig bauen? Wie können wir das automatisieren?“

- Artikel: `src/blog/<adresse>.md`, Kopf und Regeln in `src/lib/blog.ts`. Übersicht `/blog/`, Artikel `/blog/<adresse>/`, RSS `/blog/rss.xml`.
- **Entwürfe** (`entwurf: true`) stehen nirgends in Übersicht, Kopf, Sitemap oder RSS – nur als Vorschau unter `/blog/entwurf/<adresse>/`
  (noindex, robots.txt sperrt den Pfad). Kopf- und Fußlink „Blog“ erscheinen erst mit dem ersten veröffentlichten Artikel.
- **Freigabe:** Simon urteilt in `/intern/#blog` (Freigeben / Überarbeiten mit Notiz / Verwerfen), gespeichert in `club_blog_urteile`
  (`supabase/migrations/20261221120000_blog_freigabe.sql`). Umgesetzt wird beim nächsten Lauf der geplanten Aufgabe.
- **Geplante Aufgabe** „Club Ludwig: Blog schreiben“ (montags und donnerstags 10:36): setzt Urteile um und schreibt höchstens einen neuen
  Entwurf aus dem Themenplan unten – nur, wenn weniger als zwei Entwürfe auf Simon warten. Meldet jeden neuen oder überarbeiteten Entwurf mit
  `club_blog_entwurf_melden` (Push an Simon).
- Weg in die App: jeder Artikel endet mit der Fahrkarte nach `/los/?utm_source=blog&utm_campaign=<adresse>` (zählt still, gibt die Quelle an die Stores).

## Regeln für jeden Artikel

- Ziel ist eine Frage, die Leute googeln, ohne Club Ludwig zu kennen. Der Titel ist diese Frage oder Aufgabe („Wie viele Schritte sind ein Kilometer?“).
- Deutsch, „du“, kurze Sätze, konkret. 900–1.600 Wörter. Keine Floskeln („In der heutigen schnelllebigen Welt …“, „Fazit:“, „Egal ob … oder …“),
  keine Emojis, keine Ausrufezeichen-Ketten. Lieber eine Tabelle oder nummerierte Schritte als ein Absatz voller Zahlen.
- Kopf vollständig: titel, kurz (120–160 Zeichen), datum, rubrik, suchbegriff, stichworte, blick (3–5), faq (3–5 echte Fragen mit kurzer Antwort),
  wiki (1–3 passende Artikel aus `src/wiki/`), siehe (andere Blog-Artikel), quellen für Zahlen und Studien von außen.
- **Fakten:** Zahlen und Aussagen von außen nur mit Beleg (seriöse Quelle, in `quellen`). Nichts erfinden – keine Studien, keine Rekorde, keine Zitate.
  Im Zweifel weglassen oder als Faustregel kennzeichnen. Was die App kann, nur so, wie es in `src/wiki/*.md` steht.
- **Gesundheit:** keine Heilversprechen, keine Diagnosen, keine Medikamente, keine Diät-Tipps. Bei Beschwerden: ärztlich abklären.
- **Öffentlich wie das Wiki:** nichts Internes (Funktionsnamen, Admin, Prüfkonto, Quellenprüfung), keine Codes, keine Mitgliedernamen,
  nichts, was noch nicht gestartet ist. Andere Anbieter sachlich und nur mit Namen, nie abwertend.
- **Zahlen aus dem Club** (Rubrik „Aus dem Club“) nur als Summen und Durchschnitte über viele Mitglieder, nie über weniger als 20 Personen,
  ohne das Prüfkonto, ohne Namen.
- Termine (Rubrik „Termine“) nur aus dem Marschkalender (öffentliche Termine), mit Stand-Datum im Text und Links auf `/maersche/…`.

## Themenplan

Status: offen · Entwurf <Datum> · erschienen <Datum> · verworfen. Die Aufgabe nimmt das erste offene Thema von oben und setzt den Status.
Simon darf jederzeit Themen ergänzen, streichen oder umsortieren.

| Nr | Rubrik | Titel (Arbeitstitel) | Suchbegriff | Status |
| --- | --- | --- | --- | --- |
| 1 | schritte | Wie viele Schritte sind ein Kilometer? | wie viele schritte sind 1 km | Entwurf 21.12.2026 |
| 2 | langstrecke | 100 km Marsch vorbereiten: Training, Füße, Verpflegung | 100 km marsch vorbereitung | Entwurf 21.12.2026 |
| 3 | schritte | Warum zeigen Handy und Uhr unterschiedlich viele Schritte? | schritte handy und uhr unterschiedlich | Entwurf 21.12.2026 |
| 4 | langstrecke | Blasen beim Wandern: vorbeugen, tapen, versorgen | blasen wandern vermeiden | offen |
| 5 | termine | 100-km-Märsche 2027: alle Termine im Überblick | 100 km marsch 2027 | offen |
| 6 | langstrecke | Was ist ein Backyard Ultra? Regeln und Strategie | backyard ultra regeln | offen |
| 7 | schritte | Samsung Health mit Health Connect verbinden – Schritt für Schritt | samsung health health connect verbinden | offen |
| 8 | langstrecke | Wie schnell geht man? Gehtempo in km/h | gehgeschwindigkeit km/h durchschnitt | offen |
| 9 | termine | Wandermärsche 2027 in NRW | wandermarsch nrw 2027 | offen |
| 10 | langstrecke | Packliste für den ersten 50-km-Marsch | packliste 50 km wanderung | offen |
| 11 | schritte | Garmin-Schritte in Apple Health und Health Connect | garmin schritte apple health | offen |
| 12 | langstrecke | Wandern im Winter: anziehen nach dem Zwiebelprinzip | wandern winter kleidung | offen |
| 13 | schritte | Woher kommen die 10.000 Schritte – und was taugt die Zahl? | 10000 schritte am tag | offen |
| 14 | langstrecke | Nachtmarsch: so kommst du durch die Nacht | nachtmarsch tipps | offen |
| 15 | termine | Nachtmärsche und 24-Stunden-Wanderungen 2027 | 24 stunden wanderung 2027 | offen |
| 16 | langstrecke | Nach dem Marsch: die ersten Tage danach | regeneration nach langer wanderung | offen |
| 17 | schritte | Zählt die Uhr Schritte beim Kinderwagen, Laufband und Rad? | uhr zählt keine schritte kinderwagen | offen |
| 18 | club | Wann läuft der Club? Wochentage und Uhrzeiten | (Club-Zahlen) | offen |
| 19 | langstrecke | Wanderstöcke: ja oder nein bei langen Märschen? | wanderstöcke sinnvoll | offen |
| 20 | termine | Märsche im Frühjahr 2027 | wandermarsch frühling 2027 | offen |
