<script>
	import mapboxgl from 'mapbox-gl';
	import 'mapbox-gl/dist/mapbox-gl.css';
	import { onMount, onDestroy } from 'svelte';
	import { fade } from 'svelte/transition';
	import {
		COLORS,
		CLUSTER_OPTS,
		CLUSTER_PROPS,
		clusterRadius,
		clusterLabel,
		pointRadius,
		HILLSHADE_SOURCE,
		HILLSHADE_PAINT
	} from '$lib/mapLayers.js';

	let {
		existingFC = null,
		projectedFC = null, // one FeatureCollection: already resolved to {scenario, gravity}
		citiesFC = null,
		metric = 'count',
		badge = null,
		gravityLabel = '',
		selectedStateBounds = null, // [[minLon,minLat],[maxLon,maxLat]] or null
		panelWidth = 0,
		onMapClick = () => {}
	} = $props();

	const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN;

	let wrapper = $state(null);
	// Mapbox gets a dedicated child element it owns exclusively. Badge and
	// tooltip are Svelte-templated siblings, not children of this element —
	// letting Mapbox and Svelte both manage children of the same node was
	// what broke event handling (see onMount comment below).
	let mapEl = $state(null);
	let containerWidth = $state(0);
	let map;
	let mapReady = $state(false);

	// Tooltip is plain HTML overlaid on the canvas, positioned from the
	// pixel coords Mapbox hands back on mousemove — same pattern as the old
	// SVG version, just fed by map events instead of DOM events.
	let tooltip = $state(null);
	let pinned = $state(null);

	const fmtInt = new Intl.NumberFormat('en-US');
	const fmt1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

	function tipAt(point, lines) {
		const r = wrapper.getBoundingClientRect();
		return {
			x: point.x,
			y: point.y,
			flip: point.x > r.width - 230,
			lines
		};
	}

	onMount(() => {
		mapboxgl.accessToken = MAPBOX_TOKEN;

		// Defensive against dev-mode hot-reload re-running onMount: tear down
		// any prior instance properly (map.remove()) rather than touching DOM
		// nodes directly — mapEl is exclusively Mapbox's, so this is safe.
		map?.remove();
		mapReady = false;

		map = new mapboxgl.Map({
			container: mapEl,
			style: 'mapbox://styles/mapbox/dark-v11',
			center: [-96, 38.5],
			zoom: 3.4,
			minZoom: 2,
			maxZoom: 14,
			// no maxBounds: combined with minZoom + a resize to a much wider
			// aspect ratio, Mapbox's bounds-constraint math can produce a
			// degenerate camera matrix ("failed to invert matrix") and blank
			// the canvas — a known upstream issue, not worth the tradeoff here.
			attributionControl: true
		});

		map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-left');
		map.on('error', (e) => console.error('[mapbox]', e.error));

		map.on('load', () => {
			addTerrain();
			addSources();
			addCityLabels();
			addLayers();
			wireEvents();
			mapReady = true;
		});

		return () => map?.remove();
	});

	function addTerrain() {
		map.addSource('dem', HILLSHADE_SOURCE);
		map.addLayer({
			id: 'hillshade',
			type: 'hillshade',
			source: 'dem',
			paint: HILLSHADE_PAINT
		});
	}

	// Population-tiered city labels: hidden until zoomed past the continental
	// view, then denser tiers of cities appear as you go deeper — same intent
	// as the old view.k thresholds, recalibrated for Mapbox's log2 zoom scale
	// (continuous zoom means these are no longer exact step boundaries).
	function addCityLabels() {
		map.addSource('cities', {
			type: 'geojson',
			data: citiesFC ?? { type: 'FeatureCollection', features: [] }
		});
		map.addLayer({
			id: 'city-dot',
			type: 'circle',
			source: 'cities',
			minzoom: 5,
			filter: ['>=', ['get', 'pop'], ['step', ['zoom'], 1_000_000, 6.5, 300_000, 8, 100_000]],
			paint: { 'circle-radius': 2, 'circle-color': 'rgba(235,242,255,0.85)' }
		});
		map.addLayer({
			id: 'city-label',
			type: 'symbol',
			source: 'cities',
			minzoom: 5,
			filter: ['>=', ['get', 'pop'], ['step', ['zoom'], 1_000_000, 6.5, 300_000, 8, 100_000]],
			layout: {
				'text-field': ['get', 'name'],
				'text-size': 11,
				'text-offset': [0.6, 0],
				'text-anchor': 'left',
				'text-font': ['DIN Pro Regular', 'Arial Unicode MS Regular']
			},
			paint: {
				'text-color': 'rgba(220,232,252,0.85)',
				'text-halo-color': 'rgba(5,8,18,0.75)',
				'text-halo-width': 1.2
			}
		});
	}

	function addSources() {
		map.addSource('existing', {
			type: 'geojson',
			data: existingFC ?? { type: 'FeatureCollection', features: [] },
			...CLUSTER_OPTS,
			clusterProperties: CLUSTER_PROPS.existing
		});
		map.addSource('projected', {
			type: 'geojson',
			data: projectedFC ?? { type: 'FeatureCollection', features: [] },
			...CLUSTER_OPTS,
			clusterProperties: CLUSTER_PROPS.projected
		});
	}

	// Paint properties listed here (radius, opacity, color) get GPU-eased
	// automatically whenever their expression's *inputs* change — that's the
	// "transitions" requirement on the map-layer tier, no JS animation loop.
	const TRANSITION = { duration: 300 };

	function addLayers() {
		for (const [id, color, colorDeep] of [
			['existing', COLORS.existing, COLORS.existingDeep],
			['projected', COLORS.projected, COLORS.projectedDeep]
		]) {
			map.addLayer({
				id: `${id}-clusters`,
				type: 'circle',
				source: id,
				filter: ['has', 'point_count'],
				paint: {
					'circle-color': colorDeep,
					'circle-opacity': 0.55,
					'circle-stroke-width': 1.5,
					'circle-stroke-color': color,
					'circle-radius': clusterRadius(metric),
					'circle-radius-transition': TRANSITION,
					'circle-opacity-transition': TRANSITION
				}
			});
			map.addLayer({
				id: `${id}-cluster-count`,
				type: 'symbol',
				source: id,
				filter: ['has', 'point_count'],
				layout: {
					'text-field': clusterLabel(metric),
					'text-font': ['DIN Pro Medium', 'Arial Unicode MS Bold'],
					'text-size': 12
				},
				paint: { 'text-color': '#ffffff' }
			});
			map.addLayer({
				id: `${id}-point`,
				type: 'circle',
				source: id,
				filter: ['!', ['has', 'point_count']],
				paint: {
					'circle-color': color,
					'circle-opacity': 0.85,
					'circle-radius': pointRadius(metric),
					'circle-radius-transition': TRANSITION,
					'circle-blur': 0.15
				}
			});
		}
	}

	function updateMetric() {
		if (!mapReady) return;
		for (const id of ['existing', 'projected']) {
			map.setPaintProperty(`${id}-clusters`, 'circle-radius', clusterRadius(metric));
			map.setLayoutProperty(`${id}-cluster-count`, 'text-field', clusterLabel(metric));
			map.setPaintProperty(`${id}-point`, 'circle-radius', pointRadius(metric));
		}
	}
	$effect(updateMetric);

	// Scenario / gravity change → swap the projected source's data. Existing
	// clusters recompute their own bubble positions from the new index; the
	// 300ms opacity transition above is what keeps this from looking like a
	// jump-cut as counts change under a fixed metric.
	$effect(() => {
		if (!mapReady || !map.getSource('projected')) return;
		map.getSource('projected').setData(projectedFC ?? { type: 'FeatureCollection', features: [] });
	});
	$effect(() => {
		if (!mapReady || !map.getSource('existing')) return;
		map.getSource('existing').setData(existingFC ?? { type: 'FeatureCollection', features: [] });
	});

	function wireEvents() {
		const clusterLayers = ['existing-clusters', 'projected-clusters'];
		const pointLayers = ['existing-point', 'projected-point'];
		const allLayers = [...clusterLayers, ...pointLayers];

		map.on('mouseenter', allLayers, () => (map.getCanvas().style.cursor = 'pointer'));
		map.on('mouseleave', allLayers, () => {
			map.getCanvas().style.cursor = '';
			if (!pinned) tooltip = null;
		});

		map.on('mousemove', clusterLayers, (e) => {
			if (pinned) return;
			tooltip = tipAt(e.point, tipCluster(e.features[0]));
		});
		map.on('mousemove', pointLayers, (e) => {
			if (pinned) return;
			const layerId = e.features[0].layer.id;
			tooltip = tipAt(
				e.point,
				layerId.startsWith('existing') ? tipExisting(e.features[0].properties) : tipProjected(e.features[0].properties)
			);
		});

		// Click a cluster → zoom to exactly the level where it breaks apart.
		// This is the "explorable" fix: a bubble is a real object you can drill.
		// getClusterExpansionZoom is callback-based, not Promise-based — awaiting
		// it directly silently resolves to the wrong thing and easeTo no-ops.
		map.on('click', clusterLayers, (e) => {
			e.originalEvent.stopPropagation();
			const feature = e.features[0];
			const source = map.getSource(feature.source);
			source.getClusterExpansionZoom(feature.properties.cluster_id, (err, zoom) => {
				if (err) return;
				map.easeTo({ center: feature.geometry.coordinates, zoom });
			});
		});

		map.on('click', pointLayers, (e) => {
			e.originalEvent.stopPropagation();
			const layerId = e.features[0].layer.id;
			pinned = tipAt(
				e.point,
				layerId.startsWith('existing')
					? tipExisting(e.features[0].properties)
					: tipProjected(e.features[0].properties)
			);
			tooltip = null;
		});
		map.on('click', clusterLayers, (e) => {
			pinned = tipAt(e.point, tipCluster(e.features[0]));
			tooltip = null;
		});

		map.on('click', (e) => {
			if (!allLayers.some((l) => map.queryRenderedFeatures(e.point, { layers: [l] }).length)) {
				pinned = null;
				onMapClick();
			}
		});
	}

	function tipExisting(p) {
		return [
			{ h: p.name },
			p.operator && p.operator !== p.name ? { t: p.operator } : null,
			{ t: `${p.county}, ${p.stateAbb}` },
			{ t: p.sizeKnown ? `${fmtInt.format(p.sqft)} sq ft (${p.type})` : 'Size unknown' }
		].filter(Boolean);
	}
	function tipProjected(p) {
		return [
			{ h: 'Projected campus' },
			{ t: `${titleCase(p.region)} · ${gravityLabel}` },
			{ t: `${fmtInt.format(p.sqft)} sq ft · ${fmtInt.format(p.powerMw)} MW IT power` },
			{ t: `${fmt1.format(p.waterMgy)} M gal/yr cooling water` }
		];
	}
	function tipCluster(f) {
		const p = f.properties;
		const isExisting = f.layer.id.startsWith('existing');
		const lines = [{ h: `${fmtInt.format(p.point_count)} ${isExisting ? 'sites' : 'projected campuses'}` }];
		if (isExisting) {
			lines.push({ t: `${fmtInt.format(Math.round(p.totalSqft))} sq ft (area known for ${p.knownCount} of ${p.point_count})` });
		} else {
			lines.push({ t: `${fmtInt.format(Math.round(p.totalSqft))} sq ft total` });
			lines.push({ t: `${fmtInt.format(Math.round(p.totalMw))} MW · ${fmt1.format(p.totalWater)} M gal/yr water` });
		}
		lines.push({ t: 'Click to zoom in' });
		return lines;
	}
	const titleCase = (s) => s.replaceAll('_', ' ').replace(/\b\w/g, (m) => m.toUpperCase());

	// Responsive: the map lives on a <canvas> Mapbox sizes internally, so a CSS
	// width:100% on the container alone leaves the canvas's internal render
	// buffer stale — resize() re-reads clientWidth/Height and reallocates it.
	$effect(() => {
		void containerWidth;
		if (mapReady) map.resize();
	});

	// fitBounds replaces the old hand-computed xOff hack: padding.right pushes
	// the fitted region left of the panel natively, and there's no k-threshold
	// tug-of-war with the gesture handler because fitBounds and user zoom/pan
	// both go through the same camera, not a competing transform.
	$effect(() => {
		if (!mapReady) return;
		if (selectedStateBounds) {
			map.fitBounds(selectedStateBounds, {
				padding: { top: 60, bottom: 60, left: 60, right: panelWidth + 40 },
				duration: 750
			});
		} else {
			map.easeTo({ center: [-96, 38.5], zoom: 3.4, duration: 750 });
		}
	});
</script>

<div class="map" bind:this={wrapper} bind:clientWidth={containerWidth}>
	<div class="map-canvas" bind:this={mapEl}></div>

	{#if badge}
		<div class="badge">
			<div class="badge-label">{badge.label}</div>
			{#if badge.sub}<div class="badge-sub">{badge.sub}</div>{/if}
		</div>
	{/if}

	{#each [pinned ?? tooltip] as tip (tip)}
		{#if tip}
			<div
				class="tooltip"
				class:pinned={tip === pinned}
				style="left: {tip.x}px; top: {tip.y}px; transform: translate({tip.flip
					? 'calc(-100% - 14px)'
					: '14px'}, -50%)"
				transition:fade={{ duration: 120 }}
			>
				{#if tip === pinned}
					<button class="close" onclick={() => (pinned = null)} aria-label="Close">×</button>
				{/if}
				{#each tip.lines as line}
					{#if line.h}<div class="tip-h">{line.h}</div>{:else}<div>{line.t}</div>{/if}
				{/each}
			</div>
		{/if}
	{/each}
</div>

<style>
	.map {
		position: relative;
		width: 100%;
		height: 640px;
	}
	.map-canvas {
		position: absolute;
		inset: 0;
	}
	.map :global(.mapboxgl-canvas) {
		outline: none;
	}
	.badge {
		position: absolute;
		top: 18px;
		left: 22px;
		pointer-events: none;
		line-height: 1.25;
		z-index: 2;
	}
	.badge-label {
		font-size: 26px;
		font-weight: 700;
		color: #eaf6ff;
		text-shadow: 0 0 12px rgba(0, 0, 0, 0.9);
	}
	.badge-sub {
		font-size: 14px;
		color: #9fb4cc;
		text-shadow: 0 0 8px rgba(0, 0, 0, 0.9);
	}
	.tooltip {
		position: absolute;
		pointer-events: none;
		background: rgba(8, 12, 24, 0.94);
		border: 1px solid rgba(120, 200, 255, 0.35);
		border-radius: 6px;
		padding: 8px 10px;
		font-size: 12.5px;
		line-height: 1.45;
		color: #cfe3f7;
		max-width: 220px;
		z-index: 5;
	}
	.tooltip.pinned {
		pointer-events: auto;
		border-color: rgba(255, 90, 209, 0.55);
		padding-right: 24px;
	}
	.close {
		position: absolute;
		top: 2px;
		right: 2px;
		border: none;
		background: none;
		color: #8fa8c7;
		font-size: 15px;
		cursor: pointer;
		line-height: 1;
		padding: 2px 5px;
	}
	.tip-h {
		font-weight: 650;
		color: #ffffff;
	}
	@media (max-width: 700px) {
		.badge-label {
			font-size: 17px;
		}
		.badge-sub {
			font-size: 11.5px;
		}
		.badge {
			top: 10px;
			left: 12px;
		}
		.map {
			height: 480px;
		}
	}
</style>
