<script>
	import * as d3 from 'd3';
	import { onMount } from 'svelte';
	import { feature } from 'topojson-client';
	import { base } from '$app/paths';
	import MapboxMap from '$lib/components/MapboxMap.svelte';
	import ControlPanel from '$lib/components/ControlPanel.svelte';

	// The animation's "axis": scenario intensity, NOT time. The IM3 atlas has
	// no construction dates; each step is one alternative future through 2035.
	const STEPS = [
		{ key: null, label: 'Existing data centers', short: 'Today' },
		{ key: 'low', label: 'Low-growth scenario', short: 'Low' },
		{ key: 'moderate', label: 'Moderate-growth scenario', short: 'Mod' },
		{ key: 'high', label: 'High-growth scenario', short: 'High' },
		{ key: 'higher', label: 'Higher-growth scenario', short: 'Higher' }
	];

	// data (fetched once from /static/data)
	let existingFC = $state(null);
	let projected = $state(null); // {scenario: {gravity: FeatureCollection}}
	let citiesFC = $state(null);
	let stateFeatures = $state([]); // GeoJSON features, unprojected lon/lat

	// shared UI state — lives here because both children react to it
	let step = $state(0);
	let playing = $state(false);
	let gravity = $state(100); // 0 = cheapest land, 100 = near existing hubs
	let metric = $state('count'); // 'count' | 'sqft' — the data-state toggle
	let selectedStateName = $state(null);
	let panelWidth = $state(280);

	onMount(async () => {
		// base is '' locally, '/data-centers' (or whatever the repo is named)
		// once deployed to GitHub Pages — these are plain fetches, not
		// SvelteKit-managed asset references, so they don't get the base
		// path applied automatically.
		const [ex, pj, ct, topoStates] = await Promise.all([
			d3.json(`${base}/data/geo/existing.geojson`),
			d3.json(`${base}/data/geo/projected.geojson`),
			d3.json(`${base}/data/geo/cities.geojson`),
			d3.json(`${base}/data/states-10m.json`)
		]);
		existingFC = ex;
		projected = pj;
		citiesFC = ct;
		stateFeatures = feature(topoStates, topoStates.objects.states).features;
		playing = true; // start the sweep once data is on screen
	});

	// autoplay: step forward every 3s while playing; the effect's cleanup
	// clears the timer whenever playing flips or the page unmounts
	$effect(() => {
		if (!playing) return;
		const timer = setInterval(() => {
			if (step >= STEPS.length - 1) {
				playing = false;
			} else {
				step += 1;
			}
		}, 3000);
		return () => clearInterval(timer);
	});

	let projectedFC = $derived(
		projected && STEPS[step].key ? projected[STEPS[step].key][String(gravity)] : { type: 'FeatureCollection', features: [] }
	);

	let selectedStateFeature = $derived(
		stateFeatures.find((s) => s.properties.name === selectedStateName) ?? null
	);
	// d3.geoBounds operates on spherical (lon/lat) coordinates directly, which
	// is exactly the format mapboxgl.fitBounds expects — no projection math.
	let selectedStateBounds = $derived(
		selectedStateFeature ? d3.geoBounds(selectedStateFeature) : null
	);
	let stateNames = $derived(stateFeatures.map((s) => s.properties.name).sort(d3.ascending));

	let counts = $derived({
		existing: existingFC?.features.length ?? 0,
		projected: projectedFC.features.length,
		powerMw: d3.sum(projectedFC.features, (d) => d.properties.powerMw)
	});

	let gravityLabel = $derived(gravity === 0 ? 'sited on cheapest land' : "sited near today's hubs");

	let badge = $derived({
		label: STEPS[step].label,
		sub:
			step === 0
				? `${counts.existing.toLocaleString()} sites · IM3 atlas`
				: `${counts.projected.toLocaleString()} projected campuses · ${gravityLabel}`
	});

	function handleStep(i) {
		step = i;
		playing = false;
	}
</script>

<svelte:head>
	<title>Data Centers in the U.S.</title>
</svelte:head>

<main>
	<header>
		<h1>Data Centers in the U.S.</h1>
		<p>
			All existing data centers appear blue, and all projected data centers appear pink. Dense
			areas group into numbered clusters — click one to zoom in until it breaks apart. Projections
			come from the IM3 Open Source Data Center Atlas, which sites up to 1,870 new data centers
			across the contiguous U.S. by 2035 under its highest-growth scenario. Click on a state, or
			use the panel, to zoom in and explore.
		</p>
	</header>

	<div class="stage">
		<MapboxMap
			{existingFC}
			{projectedFC}
			{citiesFC}
			{metric}
			{badge}
			{gravityLabel}
			{selectedStateBounds}
			{panelWidth}
			onMapClick={() => (selectedStateName = null)}
		/>
		<ControlPanel
			bind:measuredWidth={panelWidth}
			steps={STEPS}
			{step}
			{playing}
			{gravity}
			{metric}
			{stateNames}
			{selectedStateName}
			{counts}
			onStep={handleStep}
			onTogglePlay={() => (playing = !playing)}
			onGravity={(g) => (gravity = g)}
			onMetric={(m) => (metric = m)}
			onSelectState={(name) => (selectedStateName = name)}
		/>
	</div>

	<footer>
		Data: <a href="https://github.com/immm-sfa/datacenter-atlas/" target="_blank" rel="noopener noreferrer">IM3 Open-Source Data Center Atlas</a> (v2026.02.09; existing sites) and IM3 Projected US
		Data Center Locations (CERF model; projections through 2035, contiguous US; growth scenarios
		follow EPRI 2024 rates of 3.71–15% annual demand growth from 2023). The "where built" toggle
		sets the model's market-gravity weight to 0% (cost-driven) or 100% (market-driven); the
		dataset also includes intermediate blends. Basemap: Mapbox Dark with terrain hillshade. Sites
		cluster by proximity; switch the size metric to compare by count or by total floor area.
		Scenarios are alternative model futures, not predictions.
	</footer>
</main>

<style>
	:global(body) {
		background: #05060f;
		color: #cfe3f7;
		font-family:
			'Inter',
			-apple-system,
			BlinkMacSystemFont,
			'Segoe UI',
			sans-serif;
	}
	main {
		max-width: 1180px;
		margin: 0 auto;
		padding: 28px 20px 40px;
	}
	header {
		max-width: 760px;
		margin-bottom: 18px;
	}
	h1 {
		font-size: 30px;
		margin: 0 0 8px;
		color: #ffffff;
		letter-spacing: -0.01em;
	}
	header p {
		margin: 0;
		font-size: 15px;
		line-height: 1.55;
		color: #9fb4cc;
	}
	.stage {
		position: relative;
		border-radius: 12px;
		overflow: hidden;
		border: 1px solid rgba(120, 160, 220, 0.18);
	}
	footer {
		margin-top: 14px;
		font-size: 11.5px;
		line-height: 1.55;
		color: #6d82a1;
		max-width: 860px;
	}
	footer a {
		color: #9fb4cc;
		text-decoration: underline;
		text-underline-offset: 2px;
	}
	footer a:hover {
		color: #cfe3f7;
	}
	@media (max-width: 700px) {
		main {
			padding: 16px 10px 96px; /* bottom room for the sheet's handle */
		}
		h1 {
			font-size: 22px;
		}
		header p {
			font-size: 13.5px;
		}
		.stage {
			border-radius: 8px;
		}
	}
</style>
