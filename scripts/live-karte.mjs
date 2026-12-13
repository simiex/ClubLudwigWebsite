// Karten für die Shop-Live-Ansicht (/intern/#live, Simon 13.12.2026) – schreibt public/intern/live-karte.json.
// Europa: Lambert flächentreu um 10,5° O / 50,8° N, Welt: Equal Earth. Die Rechnung für die Punkte
// steht in src/scripts/intern-live.ts (projEuropa/projWelt) – Mitte, Maßstab und Verschiebung kommen aus der JSON.
// Daten: Natural Earth (gemeinfrei) über world-atlas.
// Aufruf: npm i --no-save world-atlas@2 topojson-client@3 d3-geo@3 && node scripts/live-karte.mjs
import fs from 'fs';
import { feature, mesh, merge } from 'topojson-client';
import { geoAzimuthalEqualArea, geoEqualEarth, geoPath } from 'd3-geo';
const t50 = JSON.parse(fs.readFileSync('node_modules/world-atlas/countries-50m.json'));
const t110 = JSON.parse(fs.readFileSync('node_modules/world-atlas/countries-110m.json'));
const LIEFER = new Set(['276', '040', '528', '056', '442']); // DE AT NL BE LU
const runde = (d) => (d || '').replace(/-?\d+\.\d+/g, (z) => (Math.round(+z * 10) / 10).toString());

function karte(topo, proj, B, H) {
  const p = geoPath(proj);
  const laender = feature(topo, topo.objects.countries).features;
  const land = runde(p(merge(topo, topo.objects.countries.geometries.filter((g) => g.id !== '010'))));
  const liefer = runde(p({ type: 'FeatureCollection', features: laender.filter((f) => LIEFER.has(f.id)) }));
  const grenzen = runde(p(mesh(topo, topo.objects.countries, (a, b) => a !== b)));
  return { B, H, land, liefer, grenzen };
}
// Europa
const EB = 1000, EH = 760;
const eu = geoAzimuthalEqualArea().rotate([-10.5, -50.8]).scale(2300).translate([EB / 2, EH / 2]).clipExtent([[0, 0], [EB, EH]]).precision(0.3);
// Welt
const WB = 1000, WH = 500;
const we = geoEqualEarth().scale(178).translate([WB / 2, WH / 2 + 18]).precision(0.3);
const out = {
  europa: { ...karte(t50, eu, EB, EH), mitte: [10.5, 50.8], scale: 2300, tx: EB / 2, ty: EH / 2 },
  welt: { ...karte(t110, we, WB, WH), scale: 178, tx: WB / 2, ty: WH / 2 + 18 },
};
// Prüfpunkte, damit die Rechnung im Browser dieselbe ist
out.pruef = { koeln: eu([6.96, 50.94]), wien: eu([16.37, 48.2]), weltKoeln: we([6.96, 50.94]), weltSydney: we([151.2, -33.87]) };
fs.writeFileSync(new URL('../public/intern/live-karte.json', import.meta.url), JSON.stringify(out));
for (const k of ['europa', 'welt']) console.log(k, Object.fromEntries(['land', 'liefer', 'grenzen'].map((x) => [x, out[k][x].length])));
console.log(out.pruef);
