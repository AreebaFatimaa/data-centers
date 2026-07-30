// Mapbox style expressions, kept out of the component so they stay readable.
//
// An "expression" is a JSON-encoded formula Mapbox evaluates per feature on the
// GPU: ['get','point_count'] reads a property, ['interpolate',...] maps a number
// onto a paint value. This is the replacement for the old d3.scaleSqrt() — the
// scale now lives in the style, so 3,000 marks resize without touching the DOM.

export const EXISTING = 'existing';
export const PROJECTED = 'projected';

export const COLORS = {
	existing: '#3ed4f0', // cyan — sites operating today
	existingDeep: '#1da8e8',
	projected: '#ff4fd0', // pink — IM3 model output
	projectedDeep: '#ff2ea6'
};

// Bubble area should be proportional to the value it encodes, so radius scales
// with sqrt(value). Mapbox has no sqrt, but ['^', x, 0.5] is the same thing.
// interpolate() clamps outside its domain, which is what keeps the one giant
// continent-wide cluster at low zoom from ballooning off screen.
const R_MIN = 13; // floor: must fit the two- or three-digit count label
const R_MAX = 40;

function sqrtScale(prop, maxValue) {
	return [
		'interpolate',
		['linear'],
		['^', ['coalesce', ['get', prop], 0], 0.5],
		0,
		R_MIN,
		Math.sqrt(maxValue),
		R_MAX
	];
}

// Domains from the data: the worst 0.5° cell holds ~277 existing sites /
// ~180 M sq ft, and regional clusters at zoom 3–4 run larger still, so the caps
// sit above the common range and let genuine outliers clamp.
const DOMAIN = {
	count: 600,
	sqft: 250_000_000
};

// The metric toggle — the reader's data-state control. Switching metric swaps
// which expression drives circle-radius; because radius is a transitionable
// paint property, every bubble eases to its new size instead of jumping.
export const METRICS = [
	{ key: 'count', label: 'Number of sites', prop: 'point_count' },
	{ key: 'sqft', label: 'Total floor area', prop: 'totalSqft' }
];

export function clusterRadius(metric) {
	return metric === 'sqft' ? sqrtScale('totalSqft', DOMAIN.sqft) : sqrtScale('point_count', DOMAIN.count);
}

// Individual sites (past clusterMaxZoom) stay area-encoded on their own sqft,
// against the largest single site in the atlas (26.6 M sq ft).
export function pointRadius(metric) {
	if (metric === 'sqft') {
		return [
			'interpolate',
			['linear'],
			['^', ['coalesce', ['get', 'sqft'], 0], 0.5],
			0,
			3.5,
			Math.sqrt(26_600_000),
			14
		];
	}
	// under the count metric every site counts as exactly one → uniform dot
	return 5;
}

// The number printed on the bubble tracks whatever the bubble's size encodes,
// so size and label never tell different stories. Expression arithmetic runs on
// the GPU, so this reformats 300 labels for free on toggle.
export function clusterLabel(metric) {
	if (metric === 'sqft') {
		return [
			'concat',
			['to-string', ['round', ['/', ['coalesce', ['get', 'totalSqft'], 0], 1_000_000]]],
			'M'
		];
	}
	return ['to-string', ['get', 'point_count']];
}

// clusterProperties are computed by supercluster as it builds its index, which
// is why they must be declared at source-creation time: the sums are baked into
// the cluster features themselves, not derived on hover.
export const CLUSTER_PROPS = {
	existing: {
		totalSqft: ['+', ['coalesce', ['get', 'sqft'], 0]],
		// how many of the sites in this cluster have a published area, so the
		// tooltip can say "area known for 12 of 18" instead of implying 0 sq ft
		knownCount: ['+', ['case', ['get', 'sizeKnown'], 1, 0]]
	},
	projected: {
		totalSqft: ['+', ['coalesce', ['get', 'sqft'], 0]],
		totalMw: ['+', ['coalesce', ['get', 'powerMw'], 0]],
		totalWater: ['+', ['coalesce', ['get', 'waterMgy'], 0]]
	}
};

export const CLUSTER_OPTS = {
	cluster: true,
	// stop clustering at z11 — by then you are inside a county and want to see
	// the individual buildings, which is the whole point of drilling in
	clusterMaxZoom: 11,
	// pixel radius at which two points merge. 45 keeps neighbouring metros
	// (Ashburn vs. Manassas) as separate bubbles instead of one Virginia blob.
	clusterRadius: 45
};

export const HILLSHADE_SOURCE = {
	type: 'raster-dem',
	url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
	tileSize: 512,
	maxzoom: 14
};

// Replaces static/relief-albers.png. Same intent — terrain legible under the
// dots — but computed from elevation tiles, so it sharpens as you zoom instead
// of pixelating, and the colours are tuned to the blue-black night palette.
export const HILLSHADE_PAINT = {
	'hillshade-exaggeration': 0.45,
	'hillshade-shadow-color': '#04060d',
	'hillshade-highlight-color': '#4a6888',
	'hillshade-accent-color': '#0b1120'
};
