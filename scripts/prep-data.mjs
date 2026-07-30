// One-time build script: slim the IM3 source data into the two JSON files the
// app fetches at runtime (static/data/).
//
// 1. existing.json — the 1,479 existing data centers from the IM3 atlas CSV.
//    sqft is null for "point"-type rows; the map draws those at a fixed
//    minimum radius with a distinct style (never imputed).
// 2. projected.json — all 20 scenario × market-gravity-weight combinations,
//    reduced from full campus polygons (~25 MB) to centroids + the attributes
//    we display (~1 MB). Keyed [scenario][weight] -> array of campuses.
//
// When IM3 ships an updated atlas: drop the new files in the repo root with
// the same layout and re-run. Nothing else in the app needs to change.
//
// Usage: node scripts/prep-data.mjs

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { csvParse, autoType } from 'd3';
import proj4 from 'proj4';

// The scenario GeoJSONs are NOT in lon/lat: they declare ESRI:102003
// (USA Contiguous Albers Equal Area Conic, meters). Centroids are computed in
// that planar space, then inverse-projected to WGS84 lon/lat for the map.
const ALBERS_102003 =
	'+proj=aea +lat_1=29.5 +lat_2=45.5 +lat_0=37.5 +lon_0=-96 +x_0=0 +y_0=0 +datum=NAD83 +units=m +no_defs';
const toLonLat = proj4(ALBERS_102003, 'WGS84').forward;

// Planar area-weighted centroid of a polygon ring (shoelace formula).
function ringCentroid(ring) {
	let a = 0,
		cx = 0,
		cy = 0;
	for (let i = 0; i < ring.length - 1; i++) {
		const [x0, y0] = ring[i];
		const [x1, y1] = ring[i + 1];
		const cross = x0 * y1 - x1 * y0;
		a += cross;
		cx += (x0 + x1) * cross;
		cy += (y0 + y1) * cross;
	}
	return { cx: cx / (3 * a), cy: cy / (3 * a), area: Math.abs(a / 2) };
}

// Centroid of a Polygon/MultiPolygon feature: largest outer ring wins.
function featureCentroid(geom) {
	const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
	let best = null;
	for (const poly of polys) {
		const c = ringCentroid(poly[0]);
		if (!best || c.area > best.area) best = c;
	}
	return toLonLat([best.cx, best.cy]);
}

const ROOT = new URL('../..', import.meta.url).pathname; // repo root
const OUT = new URL('../static/data/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const r4 = (x) => Math.round(x * 1e4) / 1e4;

// --- existing data centers ---
const csv = readFileSync(
	`${ROOT}im3_open_source_data_center_atlas_v2026.02.09.csv`,
	'utf8'
);
const existing = csvParse(csv, autoType).map((d) => ({
	name: d.name ?? d.operator ?? 'Unnamed data center',
	operator: d.operator ?? null,
	state: d.state,
	stateAbb: d.state_abb,
	county: d.county,
	type: d.type,
	sqft: d.sqft ?? null,
	lon: r4(d.lon),
	lat: r4(d.lat)
}));
writeFileSync(`${OUT}existing.json`, JSON.stringify(existing));
console.log(
	`existing.json: ${existing.length} sites, ${existing.filter((d) => d.sqft == null).length} without sqft`
);

// --- projected campuses: polygons -> centroids ---
const scenarios = ['low', 'moderate', 'high', 'higher'];
const weights = [0, 25, 50, 75, 100];
const projected = {};
for (const s of scenarios) {
	projected[s] = {};
	for (const w of weights) {
		const geo = JSON.parse(
			readFileSync(`${ROOT}${s}_growth/${s}_growth_${w}_market_gravity.geojson`, 'utf8')
		);
		const crs = geo.crs?.properties?.name ?? '';
		if (!crs.includes('102003'))
			throw new Error(`${s}_${w}: expected ESRI:102003 coordinates, got "${crs}" — update ALBERS_102003`);
		projected[s][w] = geo.features.map((f) => {
			const [lon, lat] = featureCentroid(f.geometry);
			const p = f.properties;
			return {
				id: p.id,
				region: p.region,
				sqft: p.campus_size_square_ft,
				powerMw: p.data_center_it_power_mw,
				waterMgy: Math.round(p.cooling_water_demand_mgy * 100) / 100,
				costMusd: p.total_cost_million_usd,
				lon: r4(lon),
				lat: r4(lat)
			};
		});
		console.log(`${s} × ${w}: ${projected[s][w].length} campuses`);
	}
}
writeFileSync(`${OUT}projected.json`, JSON.stringify(projected));
