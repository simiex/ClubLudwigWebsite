/**
 * Zeichen der Wiki-Artikel – je Adresse ein Strichbild im 48er-Raster, Marschpass-Tusche.
 * Klassen: .a = Glut-Strich, .af = Glut-Fläche, .f = Tinten-Fläche, .d = gestrichelt,
 * .dreh / .wipp / .puls / .lauf = Teile, die sich beim Darüberfahren bewegen (Zeichen.astro).
 * Nur eigene Zeichen – keine Icon-Sammlungen.
 */
import { SUN_PATH } from './sun';

const sonne = (x: number, y: number, s: number, klasse = 'af dreh') =>
  `<g class="${klasse}" style="transform-origin:${x}px ${y}px"><path transform="translate(${x - s / 2} ${y - s / 2}) scale(${s / 1200})" d="${SUN_PATH}"/></g>`;

export const ZEICHEN: Record<string, string> = {
  'club-ludwig': `<circle cx="24" cy="24" r="21" class="d"/>${sonne(24, 24, 30)}`,

  schritte: `<g class="wipp" style="transform-origin:16px 30px"><ellipse cx="15" cy="22.5" rx="4.6" ry="7.6" transform="rotate(-10 15 22.5)"/><ellipse cx="16.8" cy="35.2" rx="3.3" ry="3.7"/></g><g class="wipp2" style="transform-origin:32px 20px"><ellipse class="a" cx="32.5" cy="12.5" rx="4.6" ry="7.6" transform="rotate(10 32.5 12.5)"/><ellipse class="a" cx="30.6" cy="25.2" rx="3.3" ry="3.7"/></g><path class="d" d="M8 44h32"/>`,

  'tagesziel-und-serie': `<circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="15" class="d dreh" style="transform-origin:24px 24px"/>${sonne(24, 24, 18, 'af puls')}<path d="M6 41l5-5M42 41l-5-5" class="a"/>`,

  proviant: `<path d="M19 8h10M20.5 8v5.5c0 1-1 1.6-2.3 2.6C16.4 17.4 15 19.3 15 22v16c0 1.7 1.3 3 3 3h12c1.7 0 3-1.3 3-3V22c0-2.7-1.4-4.6-3.2-5.9-1.3-1-2.3-1.6-2.3-2.6V8"/><path class="af welle" d="M16 27c2.6-1.6 5.4 1.6 8 0s5.4-1.6 8 0V38c0 1.2-.9 2-2 2H18c-1.1 0-2-.8-2-2z" style="stroke:none"/><path d="M15 25h18" class="d"/>`,

  tagesliga: `<path d="M5 41h38M17 41V22h14v19M5 41V30h12M31 41V27h12"/><path d="M24 29v6M21.5 31h2.5" /><g class="puls" style="transform-origin:24px 12px"><path class="a" d="M24 5l2 4.6 5 .5-3.8 3.3 1.1 4.9L24 15.8l-4.3 2.5 1.1-4.9L17 10.1l5-.5z"/></g>`,

  duelle: `<path class="wipp" style="transform-origin:24px 24px;stroke-width:3" d="M5 21c4 3 8 4 12.5 3.5M30.5 24.5c4.5.5 8.5-.5 12.5-3.5"/><path class="wipp" style="transform-origin:24px 24px;stroke-width:1" d="M7 21.6l1.6 1.2M10 22.8l1.4 1M13.4 23.6l1.4.9M33 24.5l1.4-.9M36.4 23.6l1.4-1M39.6 22.4l1.4-1.2"/><circle cx="24" cy="24.5" r="6.5"/>${sonne(24, 24.5, 9)}<circle cx="5" cy="17" r="2.6" class="f"/><circle cx="43" cy="17" r="2.6"/>`,

  'chaos-karten': `<g class="faecher1" style="transform-origin:24px 40px"><rect x="8" y="10" width="17" height="25" rx="3" transform="rotate(-14 16.5 22.5)"/></g><g class="faecher2" style="transform-origin:24px 40px"><rect x="20" y="9" width="17" height="25" rx="3" transform="rotate(10 28.5 21.5)" class="fl"/><path class="a" d="M30 14l-5 8h5l-2.2 7 6.2-9h-5z" transform="rotate(10 28.5 21.5)"/></g>`,

  saisons: `<g class="dreh" style="transform-origin:24px 24px"><path d="M24 5a19 19 0 0 1 16.5 9.5"/><path class="a" d="M42.6 20a19 19 0 0 1-9.1 20.4"/><path d="M27.5 42.7A19 19 0 0 1 7.5 33.5"/><path class="a" d="M5.4 27A19 19 0 0 1 17.5 6.2"/></g>${sonne(24, 24, 15, 'af puls')}`,

  adventsturnier: `<path d="M4 10h8v10H4M12 15h8M4 30h8v10H4M12 35h8M20 15v20M20 25h5"/><g class="puls" style="transform-origin:35px 25px"><path class="a" d="M35 15l2.6 7.4L45 25l-7.4 2.6L35 35l-2.6-7.4L25 25l7.4-2.6z"/></g>`,

  gruppen: `<path d="M24 4l16 5v12c0 10.5-7 17.5-16 22-9-4.5-16-11.5-16-22V9z"/><path class="d" d="M24 9l11.5 3.6v8.6c0 7.6-5 12.7-11.5 16-6.5-3.3-11.5-8.4-11.5-16v-8.6z"/>${sonne(24, 22, 14)}`,

  weggefaehrten: `<g class="wipp" style="transform-origin:24px 40px"><path d="M12 7l4.5 12.5Q12 25 14 31q4 7.5 10 9.5 6-2 10-9.5 2-6-2.5-11.5L36 7l-8.5 9.2Q24 15.4 20.5 16.2z"/><path class="a" d="M14.4 31.5c3.2.4 5.6 2 7.2 4.6M33.6 31.5c-3.2.4-5.6 2-7.2 4.6"/><circle cx="19.5" cy="25.5" r="1.7" class="f blinz"/><circle cx="28.5" cy="25.5" r="1.7" class="f blinz"/><path class="f" d="M22.2 32h3.6L24 34.4z"/></g>`,

  rahmen: `<circle cx="24" cy="21" r="17.5" class="a dreh d2" style="transform-origin:24px 21px"/><circle cx="24" cy="21" r="12"/><circle cx="24" cy="17.5" r="4"/><path d="M16.5 30c1.6-3.6 4.4-5.4 7.5-5.4s5.9 1.8 7.5 5.4"/><rect x="13" y="36" width="22" height="7" rx="3.5" class="fl"/><path d="M18 39.5h12" class="d"/>`,

  abzeichen: `<path d="M16 4h16l-4 13-4 3-4-3z"/><path class="a" d="M24 4v15"/><g class="wipp" style="transform-origin:24px 20px"><circle cx="24" cy="31.5" r="11.5"/><circle cx="24" cy="31.5" r="8.3" class="d"/>${sonne(24, 31.5, 11, 'af')}</g>`,

  profil: `<rect x="5" y="6" width="38" height="14" rx="3"/><path class="a lauf" d="M8 16c5-6 9 2 14-3s9 3 13-1 5 0 5 0"/><circle cx="15" cy="23" r="7" class="fl"/><path d="M26 25h14M26 31h9M9 37h9M21 37h9M33 37h6"/><path class="d" d="M5 42h38"/>`,

  laden: `<g class="wipp" style="transform-origin:24px 6px"><path d="M24 6v6"/><path d="M14 18l10-6 10 6v22a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3z"/><circle cx="24" cy="20" r="2.2"/>${sonne(24, 32, 13)}</g>`,

  premium: `<circle cx="24" cy="22" r="17"/><circle cx="24" cy="22" r="13" class="d dreh" style="transform-origin:24px 22px"/>${sonne(24, 22, 17, 'af puls')}<path d="M16 38l-3 7 5-2 3 4 2-7M32 38l3 7-5-2-3 4-2-7"/>`,

  marschkalender: `<path d="M6 12h36v8a4 4 0 0 0 0 8v8H6v-8a4 4 0 0 0 0-8z"/><path class="d" d="M33 12v24"/><path d="M11 18h12M11 24h8"/><text x="14" y="34.5" class="zahl">12</text><circle cx="38" cy="24" r="0" /><circle class="af puls" cx="37.5" cy="17" r="1.8" style="transform-origin:37.5px 17px"/>`,

  chats: `<path d="M6 9h24a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H15l-6 5v-5H6a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3z"/><path d="M38 20h4a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3h-2v5l-6-5H24a3 3 0 0 1-3-3v-4"/><g class="puls" style="transform-origin:18px 18px"><path class="af" style="stroke:none" d="M18 23.5c-4.5-3-6.5-5-6.5-7.4 0-1.8 1.4-3.1 3.1-3.1 1.4 0 2.6.8 3.4 2 .8-1.2 2-2 3.4-2 1.7 0 3.1 1.3 3.1 3.1 0 2.4-2 4.4-6.5 7.4z"/></g>`,

  botschafter: `<path d="M12 44V5"/><g class="wipp" style="transform-origin:12px 8px"><path class="a" d="M12 7h26l-7 8 7 8H12"/><path class="d" d="M16 15h12"/></g><circle cx="12" cy="44" r="0"/><path d="M6 44h12"/>`,

  weltreise: `<circle cx="24" cy="24" r="18"/><g class="dreh" style="transform-origin:24px 24px"><ellipse cx="24" cy="24" rx="8" ry="18"/><path d="M6 24h36M9 14h30M9 34h30"/></g><path class="a d lauf" d="M4 30C12 10 34 6 44 18"/><circle cx="44" cy="18" r="2.4" class="af"/>`,

  adventsweg: `<path d="M8 43V25L24 12l16 13v18z"/><path d="M5 27L24 11l19 16"/><path d="M19 43V33h10v10"/><path class="d" d="M13 31h3M32 31h3"/><g class="puls" style="transform-origin:24px 4px"><path class="a" d="M24 0l1.3 3.2L28.5 4l-3.2 1.3L24 8.5l-1.3-3.2L19.5 4l3.2-.8z"/></g>`,

  events: `<path d="M24 4v4M18 8h12"/><path d="M15 14c0-3.3 2.7-6 9-6s9 2.7 9 6v20c0 2-1 4-3 4H18c-2 0-3-2-3-4z"/><path d="M15 14h18M15 34h18M19 44h10"/><g class="flamme" style="transform-origin:24px 30px"><path class="af" style="stroke:none" d="M24 31c-3 0-4.5-2.1-4.5-4.4 0-3 2.8-4.8 4.5-8.6 1.7 3.8 4.5 5.6 4.5 8.6 0 2.3-1.5 4.4-4.5 4.4z"/></g>`,

  marschpass: `<path d="M10 5h24a4 4 0 0 1 4 4v34H14a4 4 0 0 1-4-4z"/><path d="M14 43a4 4 0 0 1-4-4"/><path d="M10 9h-2"/><g class="dreh" style="transform-origin:24px 22px"><circle cx="24" cy="22" r="9" class="a d"/></g>${sonne(24, 22, 9, 'af')}<path d="M16 36h16"/>`,

  widget: `<rect x="12" y="3" width="24" height="42" rx="5"/><path d="M21 7h6"/><rect x="16" y="12" width="16" height="16" rx="3" class="a"/><path class="a lauf" d="M18.5 24c2.5-3 4-1 6-2.5s3-4 5-4.5"/><path d="M17 34h6M25 34h6M17 39h6M25 39h6"/>`,

  garmin: `<path d="M17 9l1.5-6h11L31 9M17 39l1.5 6h11L31 39"/><circle cx="24" cy="24" r="15"/><path class="a ring" d="M24 13a11 11 0 1 1-10.4 7.4"/><path d="M24 18v6l4 2.5"/><path d="M39 21v6"/>`,

  glossar: `<path d="M24 12c-5-4-12-4-19-2v28c7-2 14-2 19 2 5-4 12-4 19-2V10c-7-2-14-2-19 2z"/><path d="M24 12v28"/><path class="a" d="M10.5 29l3.3-11h1.4l3.3 11M11.7 25.5h5.6"/><path d="M28 19h10M28 24h10M28 29h7"/>`,

  chronik: `<path d="M14 5v38"/><circle cx="14" cy="11" r="3.2" class="f"/><circle cx="14" cy="24" r="3.2"/><circle cx="14" cy="37" r="3.6" class="af puls" style="transform-origin:14px 37px"/><path d="M22 11h18M22 24h14M22 37h18"/><path class="d" d="M22 16h10M22 29h12"/>`,
};

export const zeichenVon = (slug: string) => ZEICHEN[slug] ?? ZEICHEN['club-ludwig'];
