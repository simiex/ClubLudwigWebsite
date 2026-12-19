/**
 * Bilder und Filme im Club-Wiki – alles echte Bauteile der App, aufgenommen mit der Browser-Vorschau
 * (scripts/duell-film-vorschau im App-Repo) bzw. die Renderbilder der Weggefährten. Liegen in public/wiki/.
 * Nur erfundene Namen, nichts Exklusives (keine Founder-/Gründer-Kostüme, keine Goldflocke), nichts vor seinem Start.
 */

export type Form = 'telefon' | 'karte' | 'quer';

export interface AppBild {
  bild: string;
  film?: string;
  breite: number;
  hoehe: number;
  alt: string;
  form: Form;
  unter?: string;
}

const W = '/wiki/app';
export const APP_BILDER: Record<string, AppBild> = {
  heute: { bild: `${W}/heute.webp`, film: `${W}/heute.mp4`, breite: 780, hoehe: 1096, form: 'telefon', alt: 'Heute im Marschpass: 7.412 von 10.000 Schritten, der Weg zum Ziel, darunter die Zielstempel der Woche', unter: 'Heute im Marschpass – Schritte, Weg zum Ziel, Proviant-Gurt und Zielstempel. Oben rechts schaut der Weggefährte über die Zahl.' },
  arena: { bild: `${W}/arena.webp`, film: `${W}/arena.mp4`, breite: 700, hoehe: 524, form: 'quer', alt: 'Laufendes Chaos-Duell: Glutfuchs gegen Bachotter am Seil vor dem Bergsee, 9.240 zu 8.760 Schritte', unter: 'Ein laufendes Duell auf Heute: die beiden Weggefährten am Seil, der Knoten wandert zu dem, der führt.' },
  kompass: { bild: `${W}/kompass.webp`, film: `${W}/kompass.mp4`, breite: 712, hoehe: 1032, form: 'karte', alt: 'Botschafter-Seite: Kompassrose mit einem Ring aus Plätzen und einem Seil in Glut', unter: 'Die Botschafter-Seite: jede mitgebrachte Person ein Platz am Ring, das Seil läuft durch alle, die zählen.' },
  adventsweg: { bild: `${W}/adventsweg.webp`, breite: 780, hoehe: 1130, form: 'telefon', alt: 'Der Adventsweg am 14. Dezember: 14 von 24 Türchen, ein Pfad aus Stationen den Berg hinauf zum Stern', unter: 'Der Adventsweg am 14. Dezember – 14 von 24 Stationen bis zum Gipfel.' },
  widget: { bild: `${W}/widget.webp`, breite: 730, hoehe: 1286, form: 'karte', alt: 'Die Widgets: ein mittleres mit Etappe und zwei kleine in Nacht und Papier', unter: 'Das Widget in mittel und klein – in den Farben deines Designs.' },
  stempel: { bild: `${W}/stempel.webp`, breite: 720, hoehe: 1000, form: 'karte', alt: 'Dein Verlauf im Duell mit Rekord, die fünf Duell-Stempel und das Rennen bis zum Abpfiff', unter: 'Unter der Arena: dein Verlauf, die fünf Duell-Stempel und das Rennen bis zum Abpfiff.' },
  steckbrief: { bild: `${W}/steckbrief.webp`, breite: 780, hoehe: 1120, form: 'telefon', alt: 'Steckbrief eines Glutfuchses in Bommelmütze und Weihnachtsumhang vor der Weihnachtsstube', unter: 'Der Steckbrief: ein Tipp auf den Weggefährten in einem fremden Profil.' },
  turnier: { bild: `${W}/turnier.webp`, breite: 850, hoehe: 660, form: 'quer', alt: 'Adventsturnier live auf Heute: Runde 1, die Paarungen als Band, die Spur der Runden bis zum Stern', unter: 'Das Turnier live auf Heute – die Paarungen der Runde und der Weg bis zum Stern.' },
  aufstieg: { bild: `${W}/aufstieg.webp`, breite: 720, hoehe: 940, form: 'karte', alt: 'Aufstiegsplakat: Bachotter auf Stufe III, Flussfinder', unter: 'Neue Stufe: Das Aufstiegsplakat lässt sich als Story teilen.' },
  kartentisch: { bild: `${W}/kartentisch.webp`, breite: 780, hoehe: 600, form: 'quer', alt: 'Kartentisch: zwei Schlitten-Karten mit Fortschrittsbalken bis 4.000', unter: 'Der Kartentisch: links deine Karten, rechts die deines Gegners. Der Schlitten zeigt, wie weit es bis 4.000 ist.' },
  sonnenwende: { bild: `${W}/sonnenwende.webp`, breite: 716, hoehe: 1500, form: 'karte', alt: 'Karte zum Werbe-Event Sonnenwende mit Rahmen und Feuern', unter: 'Die Karte zur Sonnenwende: Wer mitbringt, zündet Feuer im Rahmen.' },
};

/** Titelbild je Artikel. */
export type Kopf =
  | { art: 'app'; name: keyof typeof APP_BILDER }
  | { art: 'karten'; liste: string[] }
  | { art: 'rahmen'; liste: string[] }
  | { art: 'orden'; liste: string[] }
  | { art: 'weg'; tier: string; stufe: number }
  | { art: 'zeichen' };

export const KOPF: Record<string, Kopf> = {
  'club-ludwig': { art: 'weg', tier: 'fuchs', stufe: 3 },
  schritte: { art: 'zeichen' },
  'tagesziel-und-serie': { art: 'app', name: 'heute' },
  proviant: { art: 'zeichen' },
  tagesliga: { art: 'zeichen' },
  duelle: { art: 'app', name: 'arena' },
  'chaos-karten': { art: 'karten', liste: ['turbo', 'bremse', 'nebel'] },
  saisons: { art: 'rahmen', liste: ['season2', 'season4', 'season3'] },
  adventsturnier: { art: 'rahmen', liste: ['advent_dabei', 'advent_sieger'] },
  gruppen: { art: 'zeichen' },
  weggefaehrten: { art: 'weg', tier: 'otter', stufe: 4 },
  rahmen: { art: 'rahmen', liste: ['lichtbringer', 'weltumrunder', 'holztraeger'] },
  abzeichen: { art: 'orden', liste: ['duellsieg_15', 'monat', 'serie_30'] },
  profil: { art: 'zeichen' },
  laden: { art: 'rahmen', liste: ['polarlicht', 'eiskrone', 'glut'] },
  premium: { art: 'rahmen', liste: ['premium'] },
  marschkalender: { art: 'zeichen' },
  chats: { art: 'zeichen' },
  botschafter: { art: 'app', name: 'kompass' },
  weltreise: { art: 'rahmen', liste: ['shanghai', 'weltumrunder', 'weltreise'] },
  adventsweg: { art: 'app', name: 'adventsweg' },
  events: { art: 'rahmen', liste: ['lichtbringer', 'sonnenwende_6', 'holztraeger'] },
  marschpass: { art: 'app', name: 'heute' },
  widget: { art: 'app', name: 'widget' },
  garmin: { art: 'zeichen' },
  glossar: { art: 'zeichen' },
  chronik: { art: 'zeichen' },
};

export const RAHMEN_NAMEN: Record<string, string> = {
  day1: 'Day 1', tester: 'Tester', android: 'Android', season1: 'Saison 1', season2: 'Saison 2', season3: 'Saison 3 · Herbstlaub',
  season4: 'Saison 4 · Frost', season4_dabei: 'Saison 4 · dabei', botschafter_bronze: 'Botschafter Bronze', botschafter_silber: 'Botschafter Silber',
  botschafter_gold: 'Botschafter Gold', botschafter_diamant: 'Botschafter Diamant', weltreise: 'Weltreise', shanghai: 'Shanghai',
  weltumrunder: 'Weltumrunder', berlin2026: 'Berlin 2026', halloween: 'Halloween', holztraeger: 'Holzträger', lichtbringer: 'Lichtbringer',
  sonnenwende_6: 'Sonnenwende', advent_sieger: 'Turniersieger', advent_dabei: 'Adventsturnier', weihnachten: 'Weihnachten', clubkluft: 'Clubkluft',
  premium: 'Premium', polarlicht: 'Polarlicht', glut: 'Glut', eiskrone: 'Eiskrone', lichterkranz: 'Lichterkranz', bescherung: 'Bescherung',
  weltenbummler: 'Weltenbummler',
};

export const rahmenBild = (k: string) => `/wiki/rahmen/${k}.webp`;
export const ordenBild = (k: string) => `/wiki/abzeichen/${k}.webp`;
export const kartenFilm = (k: string) => `/wiki/karten/${k}.mp4`;
export const kartenBild = (k: string) => `/wiki/karten/${k}.webp`;

export const WEG = {
  fuchs: { name: 'Glutfuchs', element: 'Feuer', farbe: '#EE7440', stufen: ['Funke', 'Glut', 'Pfadfinder', 'Bergführer', 'Legende'], saetze: ['Gerade geschlüpft. Noch ganz Ohr.', 'Läuft mit, Tag für Tag.', 'Packt den Rucksack. Kennt jeden Weg.', 'Hält das Seil. Bringt das Licht.', 'Trägt die Sonne.'] },
  otter: { name: 'Bachotter', element: 'Wasser', farbe: '#7FB0BE', stufen: ['Tropfen', 'Quelle', 'Flussfinder', 'Bergseehüter', 'Legende'], saetze: ['Hält den ersten Kiesel ganz fest.', 'Findet Wasser, wo du Durst hast.', 'Hat die Karte immer dabei.', 'Kennt jeden Weg am Wasser.', 'Trägt die Sonne über den See.'] },
  murmel: { name: 'Murmeltier', element: 'Erde', farbe: '#9DB38A', stufen: ['Kiesel', 'Pfeifer', 'Sammler', 'Hüttenwirt', 'Legende'], saetze: ['Noch mehr Fell als Murmeltier.', 'Pfeift, wenn du stehen bleibst.', 'Proviant für fünf schlechte Tage.', 'Trägt das Holz für die Hütte.', 'Trägt die Sonne auf den Berg.'] },
  dohle: { name: 'Alpendohle', element: 'Luft', farbe: '#C9D6E3', stufen: ['Flaum', 'Aufwind', 'Kundschafter', 'Gipfelwächter', 'Legende'], saetze: ['Noch nie geflogen. Gleich.', 'Trägt den Ring mit der Sonne.', 'Bringt die Post bis auf den Gipfel.', 'Wartet am Gipfel auf dich.', 'Trägt die Sonne in den Wind.'] },
} as const;
export type Tier = keyof typeof WEG;
export const wegBild = (teil: 'grund' | 'fig' | 'figzu' | 'pt' | 'frei', tier: string, stufe: number) => `/wiki/weg/${teil}_${tier}_${stufe}.webp`;
