<script>
	import * as d3 from 'd3';
	import { onMount } from 'svelte';
	import { Tween } from 'svelte/motion';

	let {
		steps = [],
		step = 0,
		playing = false,
		gravity = 100,
		metric = 'count',
		stateNames = [],
		selectedStateName = null,
		counts = null,
		measuredWidth = $bindable(280),
		onStep = () => {},
		onTogglePlay = () => {},
		onGravity = () => {},
		onMetric = () => {},
		onSelectState = () => {}
	} = $props();

	// Purely-local UI state: no other component cares whether we're collapsed.
	// On phones the panel is a bottom sheet and starts collapsed so the map
	// gets the whole screen.
	let collapsed = $state(false);
	let isMobile = $state(false);
	onMount(() => {
		const mq = window.matchMedia('(max-width: 700px)');
		isMobile = mq.matches;
		collapsed = isMobile;
		// listen, not just read once — maximizing/restoring the window can
		// cross the breakpoint without a page reload
		const onChange = (e) => (isMobile = e.matches);
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});

	// The map needs this to pad fitBounds away from the panel — real measured
	// pixels via clientWidth, replacing the old hardcoded "~150px ≈ half the
	// panel" guess. On mobile the panel is a bottom sheet, not a right-hand
	// overlay, so it shouldn't push the map's fitted region sideways at all.
	let asideEl = $state(null);
	let asideWidth = $state(0);
	$effect(() => {
		measuredWidth = isMobile ? 0 : asideWidth;
	});

	const fmtInt = d3.format(',');

	// Readout numbers ease toward each new value instead of jump-cutting on
	// every scenario/gravity/state change — the HTML-tier transition, distinct
	// from the map's own paint-property easing on the canvas.
	let tExisting = new Tween(0, { duration: 500 });
	let tProjected = new Tween(0, { duration: 500 });
	let tPowerMw = new Tween(0, { duration: 500 });
	$effect(() => {
		tExisting.target = counts?.existing ?? 0;
		tProjected.target = counts?.projected ?? 0;
		tPowerMw.target = counts?.powerMw ?? 0;
	});
</script>

<aside class:collapsed class:sheet={isMobile} bind:this={asideEl} bind:clientWidth={asideWidth}>
	<button
		class="collapse-btn"
		onclick={() => (collapsed = !collapsed)}
		aria-label={collapsed ? 'Open controls' : 'Hide controls'}
	>
		{#if isMobile}
			{collapsed ? '⌃ Controls' : '⌄ Hide'}
		{:else}
			{collapsed ? '‹' : '›'}
		{/if}
	</button>

	{#if !collapsed}
		<div class="body">
			<section>
				<h2>Growth scenario</h2>
				<div class="row">
					<button class="play" onclick={onTogglePlay} aria-label={playing ? 'Pause' : 'Play'}>
						{playing ? '⏸' : '▶'}
					</button>
					<input
						type="range"
						min="0"
						max={steps.length - 1}
						step="1"
						value={step}
						oninput={(e) => onStep(+e.currentTarget.value)}
						aria-label="Scenario"
					/>
				</div>
				<div class="ticks">
					{#each steps as s, i}
						<button class="tick" class:active={i === step} onclick={() => onStep(i)}>
							{s.short}
						</button>
					{/each}
				</div>
				<p class="note">
					IM3 siting scenarios are alternative futures for 2035, not a timeline — each step
					replaces the last.
				</p>
			</section>

			<section>
				<h2>Where would they be built?</h2>
				<div class="toggle" role="group" aria-label="Siting assumption">
					<button class:on={gravity === 0} disabled={step === 0} onclick={() => onGravity(0)}>
						Spread to cheapest land
					</button>
					<button class:on={gravity === 100} disabled={step === 0} onclick={() => onGravity(100)}>
						Clustered near today's hubs
					</button>
				</div>
				<p class="note">
					Each state gets the same number of new data centers either way — this choice only moves
					them within states. Zoom into a state to see the difference.
				</p>
			</section>

			<section>
				<h2>Cluster bubbles by</h2>
				<div class="toggle" role="group" aria-label="Cluster size metric">
					<button class:on={metric === 'count'} onclick={() => onMetric('count')}>
						Number of sites
					</button>
					<button class:on={metric === 'sqft'} onclick={() => onMetric('sqft')}>
						Total floor area
					</button>
				</div>
				<p class="note">Changes what each cluster's size and label represent.</p>
			</section>

			<section>
				<h2>Zoom to state</h2>
				<select
					value={selectedStateName ?? ''}
					onchange={(e) => onSelectState(e.currentTarget.value || null)}
				>
					<option value="">United States</option>
					{#each stateNames as name}
						<option value={name}>{name}</option>
					{/each}
				</select>
			</section>

			{#if counts}
				<section class="readout">
					<div><b class="cyan">{fmtInt(Math.round(tExisting.current))}</b> existing data centers</div>
					<div><b class="pink">{fmtInt(Math.round(tProjected.current))}</b> projected campuses</div>
					{#if counts.projected > 0}
						<div><b class="pink">{fmtInt(Math.round(tPowerMw.current))}</b> MW projected IT power</div>
					{/if}
				</section>
			{/if}
		</div>
	{/if}
</aside>

<style>
	aside {
		position: absolute;
		top: 16px;
		right: 16px;
		width: 264px;
		background: rgba(9, 13, 26, 0.9);
		backdrop-filter: blur(6px);
		border: 1px solid rgba(120, 160, 220, 0.22);
		border-radius: 10px;
		color: #cfe3f7;
		font-size: 13px;
		z-index: 10;
	}
	aside.collapsed:not(.sheet) {
		width: 36px;
		height: 36px;
		overflow: hidden;
	}
	.collapse-btn {
		position: absolute;
		top: 4px;
		right: 4px;
		border: none;
		border-radius: 6px;
		background: rgba(120, 160, 220, 0.15);
		color: #cfe3f7;
		font-size: 16px;
		cursor: pointer;
		width: 28px;
		height: 28px;
	}
	.body {
		padding: 14px 16px 10px;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	h2 {
		font-size: 11px;
		font-weight: 650;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: #8fa8c7;
		margin: 0 0 8px;
	}
	section {
		margin: 0;
	}
	.row {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.play {
		border: 1px solid rgba(120, 200, 255, 0.4);
		background: transparent;
		color: #7de2ff;
		border-radius: 6px;
		width: 30px;
		height: 26px;
		cursor: pointer;
		flex: none;
	}
	input[type='range'] {
		width: 100%;
		accent-color: #ff5ad1;
	}
	.ticks {
		display: flex;
		justify-content: space-between;
		margin-top: 2px;
	}
	.tick {
		background: none;
		border: none;
		color: #7c92b3;
		font-size: 10.5px;
		cursor: pointer;
		padding: 2px 0;
	}
	.tick.active {
		color: #ff8fdf;
		font-weight: 650;
	}
	.toggle {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.toggle button {
		border: 1px solid rgba(120, 160, 220, 0.3);
		background: rgba(20, 28, 50, 0.6);
		color: #9fb4cc;
		border-radius: 6px;
		padding: 7px 8px;
		font-size: 12.5px;
		cursor: pointer;
		text-align: left;
	}
	.toggle button.on {
		border-color: rgba(255, 90, 209, 0.65);
		background: rgba(255, 90, 209, 0.12);
		color: #ffd7f2;
	}
	.toggle button:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.note {
		font-size: 11px;
		color: #7c92b3;
		line-height: 1.45;
		margin: 6px 0 0;
	}
	select {
		width: 100%;
		background: rgba(20, 28, 50, 0.9);
		color: #cfe3f7;
		border: 1px solid rgba(120, 160, 220, 0.3);
		border-radius: 6px;
		padding: 6px 8px;
		font-size: 13px;
	}
	.readout {
		border-top: 1px solid rgba(120, 160, 220, 0.18);
		padding-top: 10px;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.cyan {
		color: #3ed4f0;
	}
	.pink {
		color: #ff5ad1;
	}

	/* --- phone: bottom sheet --- */
	@media (max-width: 700px) {
		aside.sheet {
			position: fixed;
			top: auto;
			left: 0;
			right: 0;
			bottom: 0;
			width: 100%;
			border-radius: 14px 14px 0 0;
			border-bottom: none;
			max-height: 60vh;
			display: flex;
			flex-direction: column;
		}
		aside.sheet .collapse-btn {
			position: static;
			width: 100%;
			height: 34px;
			border-radius: 14px 14px 0 0;
			background: rgba(120, 160, 220, 0.12);
			font-size: 13px;
			flex: none;
		}
		aside.sheet .body {
			overflow-y: auto;
		}
		aside.sheet.collapsed {
			height: auto;
		}
	}
</style>
