import './wiki-wischen';
/**
 * Leben im Club-Wiki: Einblenden beim Scrollen, Videos nur abspielen, wenn sie im Bild sind,
 * Zahlen zählen hoch. Mit „Bewegung reduzieren“ steht alles still (Videos zeigen ihr Standbild).
 */
const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const de = new Intl.NumberFormat('de-DE');

function zaehlen(el: HTMLElement) {
  const ziel = Number(el.dataset.zaehlen);
  if (!Number.isFinite(ziel)) return;
  if (still) { el.textContent = de.format(ziel); return; }
  const dauer = Number(el.dataset.dauer ?? 1400);
  const start = performance.now();
  const schritt = (t: number) => {
    const p = Math.min(1, (t - start) / dauer);
    const e = 1 - Math.pow(1 - p, 3);
    el.textContent = de.format(Math.round(ziel * e));
    if (p < 1) requestAnimationFrame(schritt);
  };
  requestAnimationFrame(schritt);
}

const zeigen = new IntersectionObserver(
  (eintraege) => {
    for (const e of eintraege) {
      if (!e.isIntersecting) continue;
      const el = e.target as HTMLElement;
      el.classList.add('ist-da');
      el.querySelectorAll<HTMLElement>('[data-zaehlen]').forEach(zaehlen);
      if (el.dataset.zaehlen) zaehlen(el);
      el.dispatchEvent(new CustomEvent('wiki:da'));
      zeigen.unobserve(el);
    }
  },
  { rootMargin: '0px 0px -12% 0px', threshold: 0.12 },
);

const filme = new IntersectionObserver(
  (eintraege) => {
    for (const e of eintraege) {
      const v = e.target as HTMLVideoElement;
      if (e.isIntersecting) {
        if (v.preload === 'none') v.preload = 'auto';
        v.play().catch(() => {});
      } else v.pause();
    }
  },
  { threshold: 0.25 },
);

export function beleben(wurzel: ParentNode = document) {
  wurzel.querySelectorAll<HTMLElement>('[data-zeigen]').forEach((el) => {
    if (still) { el.classList.add('ist-da'); el.querySelectorAll<HTMLElement>('[data-zaehlen]').forEach(zaehlen); el.dispatchEvent(new CustomEvent('wiki:da')); return; }
    zeigen.observe(el);
  });
  if (!still) wurzel.querySelectorAll<HTMLVideoElement>('video[data-auto]').forEach((v) => {
    v.muted = true;
    filme.observe(v);
  });
}

(window as unknown as { wikiLebt?: boolean }).wikiLebt = true;
document.documentElement.classList.add('wiki-js');
beleben();
