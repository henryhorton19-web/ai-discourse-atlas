// scripts/build-geo.mjs
// Rebuilds site/geo/countries-50m.topo.json from Natural Earth 1:50m (world-atlas). You only need this
// if you want different geometry; the committed file is ready to use.
//
//   npm install --no-save world-atlas@2 topojson-client@3 topojson-simplify@3 topojson-server@3 d3-geo@3
//   node scripts/build-geo.mjs
//
// What it does: removes Antarctica, simplifies on the sphere (keeping 30% of detail by weight), drops
// tiny islands, keeps only the country name, re-quantises, and checks every polygon winds correctly.

import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as topojson from 'topojson-client';
import * as simplify from 'topojson-simplify';
import { topology } from 'topojson-server';
import { geoArea } from 'd3-geo';

const require = createRequire(import.meta.url);
const src = JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8'));
src.objects.countries.geometries = src.objects.countries.geometries.filter(g => g.id !== '010');
delete src.objects.land;

const pre = simplify.presimplify(src, simplify.sphericalTriangleArea);
const min = simplify.quantile(pre, 0.3);
let out = simplify.simplify(pre, min);
out = simplify.filter(out, simplify.filterAttachedWeight(out, min * 2, simplify.sphericalRingArea));
const fc = topojson.feature(out, out.objects.countries);
fc.features.forEach(f => { f.properties = { name: f.properties.name }; });
const final = topology({ countries: fc }, 1e5);

const back = topojson.feature(final, final.objects.countries).features;
const inverted = back.filter(f => geoArea(f) > 6).map(f => f.properties.name);
if (inverted.length) { console.error('Inverted polygons (would fill the whole map):', inverted); process.exit(1); }

fs.writeFileSync('site/geo/countries-50m.topo.json', JSON.stringify(final));
console.log(`Wrote site/geo/countries-50m.topo.json: ${back.length} countries, ${(JSON.stringify(final).length / 1024).toFixed(0)} KB`);
