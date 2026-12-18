/**
 * Höhenlinien wie auf einer Wanderkarte – fest je Startwert, damit jede Seite immer gleich aussieht.
 * Je Kuppe Ringe mit leichtem Wellengang, geglättet als geschlossene Bézier-Kurven.
 */
function zufall(start: number) {
  let s = start >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

export function samen(text: string) {
  let h = 2166136261;
  for (const z of text) h = Math.imul(h ^ z.charCodeAt(0), 16777619);
  return h >>> 0;
}

function glatt(p: [number, number][]) {
  const n = p.length;
  let d = `M${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const p0 = p[(i - 1 + n) % n], p1 = p[i], p2 = p[(i + 1) % n], p3 = p[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d + 'Z';
}

export interface Kuppe { x: number; y: number; ringe: number; abstand: number; start?: number; streck?: number }

/** Liefert je Ring einen Pfad und ob er eine Zählhöhe ist (jede vierte Linie kräftiger). */
export function hoehenlinien(seed: number, kuppen: Kuppe[]) {
  const r = zufall(seed);
  const linien: { d: string; dick: boolean; i: number }[] = [];
  for (const k of kuppen) {
    const phasen = Array.from({ length: 4 }, () => r() * Math.PI * 2);
    const amp = [0.16, 0.09, 0.05, 0.03].map((a) => a * (0.7 + r() * 0.6));
    const streck = k.streck ?? 1.25;
    for (let i = 0; i < k.ringe; i++) {
      const rad = (k.start ?? 14) + i * k.abstand;
      const pkt: [number, number][] = [];
      for (let w = 0; w < 36; w++) {
        const a = (w / 36) * Math.PI * 2;
        let f = 1;
        for (let o = 0; o < 4; o++) f += amp[o] * Math.sin(a * (o + 2) + phasen[o] + i * 0.18 * (o + 1));
        pkt.push([k.x + Math.cos(a) * rad * f * streck, k.y + Math.sin(a) * rad * f]);
      }
      linien.push({ d: glatt(pkt), dick: i % 4 === 3, i });
    }
  }
  return linien;
}
