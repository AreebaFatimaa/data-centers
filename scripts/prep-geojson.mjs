// Converts the flat lon/lat records into GeoJSON FeatureCollections, which is
// what a Mapbox GL source consumes directly. Doing it here instead of in the
// browser keeps ~3,000 object allocations off the main thread on every toggle.
//
//   node scripts/prep-geojson.mjs
//
// Reads  static/data/{existing,projected}.json
// Writes static/data/geo/existing.geojson
//        static/data/geo/projected.geojson   ({scenario: {gravity: FC}})

import { readFile, writeFile, mkdir } from 'node:fs/promises';

const IN = 'static/data';
const OUT = 'static/data/geo';

// The UI only exposes the two endpoints of the market-gravity axis (cheapest
// land vs. today's hubs). Shipping only these halves the payload; the source
// data also carries 25/50/75 if we ever add the intermediate blends back.
const GRAVITIES = ['0', '100'];

const point = (d, props) => ({
	type: 'Feature',
	geometry: { type: 'Point', coordinates: [d.lon, d.lat] },
	properties: props
});
const fc = (features) => ({ type: 'FeatureCollection', features });

const existing = JSON.parse(await readFile(`${IN}/existing.json`, 'utf8'));
const projected = JSON.parse(await readFile(`${IN}/projected.json`, 'utf8'));
const cities = JSON.parse(await readFile(`${IN}/cities.json`, 'utf8'));

const existingFC = fc(
	existing.map((d) =>
		point(d, {
			name: d.name,
			operator: d.operator ?? '',
			county: d.county ?? '',
			stateAbb: d.stateAbb ?? '',
			type: d.type,
			// null sqft breaks the cluster sum expression, so normalise to 0 and
			// keep a flag — 105 sites genuinely have unknown area.
			sqft: d.sqft ?? 0,
			sizeKnown: d.sqft != null
		})
	)
);

const projectedOut = {};
for (const [scenario, byGravity] of Object.entries(projected)) {
	projectedOut[scenario] = {};
	for (const g of GRAVITIES) {
		projectedOut[scenario][g] = fc(
			byGravity[g].map((d) =>
				point(d, {
					id: d.id,
					region: d.region,
					sqft: d.sqft,
					powerMw: d.powerMw,
					waterMgy: d.waterMgy,
					costMusd: d.costMusd
				})
			)
		);
	}
}

const citiesFC = fc(cities.map((d) => point(d, { name: d.name, state: d.state, pop: d.pop })));

await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}/existing.geojson`, JSON.stringify(existingFC));
await writeFile(`${OUT}/projected.geojson`, JSON.stringify(projectedOut));
await writeFile(`${OUT}/cities.geojson`, JSON.stringify(citiesFC));

const kb = (s) => `${Math.round(s.length / 1024)} KB`;
console.log(`existing.geojson   ${existingFC.features.length} features`);
for (const [s, g] of Object.entries(projectedOut))
	console.log(`projected ${s.padEnd(9)} ${g['0'].features.length} features × ${GRAVITIES.length} gravities`);
console.log(`\nwrote ${kb(JSON.stringify(existingFC))} + ${kb(JSON.stringify(projectedOut))}`);
