/**
 * Seitlich wischen in den Schaubildern des Club-Wikis (`[data-wischen]` in einer `.wisch`-Hülle):
 * Am Telefon wischt der Browser selbst – ohne Einrasten, das ließ kurze Wischer auf dem iPhone zurückspringen.
 * Mit der Maus: ziehen und die Pfeilknöpfe (WischKnoepfe.astro). Die Kanten blenden aus, solange es weitergeht.
 * Bilder darin laden vor, sobald die Tafel in die Nähe kommt – Safari lädt „lazy“ in Wischleisten erst spät.
 */
const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const vorladen = new IntersectionObserver(
  (eintraege) => {
    for (const e of eintraege) {
      if (!e.isIntersecting) continue;
      e.target.querySelectorAll<HTMLImageElement>('img[loading="lazy"]').forEach((i) => (i.loading = 'eager'));
      vorladen.unobserve(e.target);
    }
  },
  { rootMargin: '700px 0px' },
);

function wischen(el: HTMLElement) {
  const huelle = el.closest<HTMLElement>('.wisch');
  vorladen.observe(el);

  let warten = 0;
  const lage = () => {
    warten = 0;
    if (!huelle) return;
    const rest = el.scrollWidth - el.clientWidth;
    huelle.classList.toggle('kann-l', el.scrollLeft > 4);
    huelle.classList.toggle('kann-r', el.scrollLeft < rest - 4);
  };
  const spaeter = () => {
    if (!warten) warten = requestAnimationFrame(lage);
  };
  el.addEventListener('scroll', spaeter, { passive: true });
  window.addEventListener('resize', spaeter);
  el.querySelectorAll('img').forEach((i) => i.addEventListener('load', spaeter, { once: true }));
  lage();
  setTimeout(lage, 300);

  huelle?.querySelectorAll<HTMLButtonElement>('[data-wisch]').forEach((b) =>
    b.addEventListener('click', () => {
      const richtung = b.dataset.wisch === 'vor' ? 1 : -1;
      el.scrollBy({ left: richtung * Math.max(140, el.clientWidth * 0.75), behavior: still ? 'auto' : 'smooth' });
    }),
  );

  /* Maus: ziehen wie mit dem Finger. Wer gezogen hat, löst danach keinen Klick aus. */
  let start = 0;
  let startLinks = 0;
  let zieht = false;
  let unten = false;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    unten = true;
    zieht = false;
    start = e.clientX;
    startLinks = el.scrollLeft;
  });
  el.addEventListener('pointermove', (e) => {
    if (!unten) return;
    const dx = e.clientX - start;
    if (!zieht && Math.abs(dx) > 5) {
      zieht = true;
      el.setPointerCapture(e.pointerId);
      el.classList.add('wisch--zieht');
    }
    if (zieht) el.scrollLeft = startLinks - dx;
  });
  const los = (e: PointerEvent) => {
    if (!unten) return;
    unten = false;
    if (zieht) {
      el.classList.remove('wisch--zieht');
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      const schlucken = (k: Event) => {
        k.preventDefault();
        k.stopPropagation();
      };
      el.addEventListener('click', schlucken, { capture: true, once: true });
      setTimeout(() => el.removeEventListener('click', schlucken, { capture: true }), 0);
    }
  };
  el.addEventListener('pointerup', los);
  el.addEventListener('pointercancel', los);
  el.addEventListener('dragstart', (e) => e.preventDefault());
}

document.querySelectorAll<HTMLElement>('[data-wischen]').forEach(wischen);
