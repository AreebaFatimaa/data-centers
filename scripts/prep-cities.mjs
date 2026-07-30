// One-time build script: fetch Natural Earth's 50m populated places (public
// domain), keep US cities, and write the slim list the map uses for labels
// that appear as the reader zooms in.
//
// Usage: node scripts/prep-cities.mjs

import { writeFileSync } from 'node:fs';

const SOURCE =
	'https://raw.githubusercontent.com/martynafford/natural-earth-geojson/master/50m/cultural/ne_50m_populated_places_simple.json';

const geo = await (await fetch(SOURCE)).json();
const cities = geo.features
	.filter((f) => f.properties.adm0name === 'United States of America')
	.map((f) => ({
		name: f.properties.name,
		state: f.properties.adm1name,
		pop: f.properties.pop_max,
		lon: Math.round(f.geometry.coordinates[0] * 1e4) / 1e4,
		lat: Math.round(f.geometry.coordinates[1] * 1e4) / 1e4
	}))
	.sort((a, b) => b.pop - a.pop);

writeFileSync(
	new URL('../static/data/cities.json', import.meta.url),
	JSON.stringify(cities)
);
console.log(`cities.json: ${cities.length} US cities, largest: ${cities[0].name} (${cities[0].pop.toLocaleString()})`);
