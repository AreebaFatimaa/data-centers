# Data Centers in the U.S.

An explorable map of existing and IM3-projected U.S. data centers, built with SvelteKit, Mapbox GL JS, and D3.

_Data Visualization with Jared Whalen — Class of 2026, CJS Data Journalism — Areeba Fatima — Week 3/4_

All existing data centers appear blue, and all projected data centers appear pink. Dense areas group into numbered clusters — click one to zoom in until it breaks apart. Projections come from the IM3 Open Source Data Center Atlas, which sites up to 1,870 new data centers across the contiguous U.S. by 2035 under its highest-growth scenario. Click on a state, or use the panel, to zoom in and explore.

## Data

- [IM3 Open-Source Data Center Atlas](https://github.com/immm-sfa/datacenter-atlas/) — existing data center sites ([project page](https://im3.pnnl.gov/datacenter-atlas))
- IM3 Projected US Data Center Locations (CERF model) — projected campuses through 2035 across four growth scenarios (low / moderate / high / higher), each sited under two market-gravity assumptions (spread to cheapest land vs. clustered near today's hubs)

## Design process

**Inspiration.** Two Observable notebooks: [Zoom-to-bounding-box](https://observablehq.com/@d3/zoom-to-bounding-box) for the pan/zoom/click-a-state interaction, and [Walmart's growth](https://observablehq.com/@mbostock/walmarts-growth) for animating between growth scenarios.

**First attempt — D3 + SVG.** The map was built with `d3.geoAlbersUsa()`, `d3.geoPath()`, `topojson-client`, `d3.scaleSqrt()`, and `d3.zoom()`, rendering existing and projected sites as individually-drawn glow circles over a pre-projected 975×610 relief image. This worked, but broke down on exploration:

- Zoom stopped effectively at the state level — there was no way to keep drilling into a specific data center.
- With 1,479 existing and up to 1,870 projected points drawn individually, dense metros (Northern Virginia especially) collapsed into an unclickable blob of overlapping glows.
- Albers USA is a composite, fixed-resolution projection — it has no tiled equivalent, so there was no way to serve more geographic detail as the reader zoomed in.
- The pipeline itself was heavy: raw data → clean assets → `d3.geoAlbersUsa` projection → `geoPath`/scale attribute values → Svelte DOM, four layers of translation for every dot on screen.

**Second attempt — Mapbox GL clusters.** Rebuilt around Mapbox's [official clustering example](https://docs.mapbox.com/mapbox-gl-js/example/cluster/), using `supercluster` (built into Mapbox GL's GeoJSON source) instead of drawing every point:

- A tiled Web Mercator basemap replaces the fixed-resolution Albers image, so roads, counties, and place names load progressively at every zoom level, and zooming is continuous instead of stopping at "state."
- Existing and projected sites each cluster into numbered bubbles. `clusterProperties` aggregates sums (`totalSqft`, `totalMw`, `totalWater`) as the index builds, so a cluster's tooltip reads real figures — "14 projected campuses · 540 MW · 609 M gal/yr" — not just a count. This is the piece the original IM3 map doesn't have.
- Clicking a cluster zooms to exactly the level where it breaks apart (`getClusterExpansionZoom`), so density itself becomes the thing you explore.
- The hillshade — previously baked into the Albers projection as a static image — is now a live `hillshade` layer over Mapbox terrain-DEM tiles, tuned to the same night-map neon palette. It now sharpens as you zoom instead of pixelating.
- Tradeoff: at the county level, a supercluster bubble in a place like Loudoun County shows existing and projected sites as separate cluster stacks rather than one blended count, so the map is read as "today vs. projected side by side" rather than a single merged total.

## Features (per assignment rubric)

- **Data state change** — a growth-scenario stepper (existing → low → moderate → high → higher growth) and a siting toggle (spread to cheapest land vs. clustered near today's hubs) both call `source.setData()` on the projected-sites source. A separate metric toggle switches what cluster bubbles are sized and labeled by: number of sites vs. total floor area.
- **Tooltips** — hovering a cluster shows its aggregated stats; hovering an individual site shows its name, operator, county, and size (or "size unknown" for the ~100 sites IM3 doesn't have area for). Clicking pins a tooltip open so it survives a hover-away.
- **Transitions** — Mapbox eases `circle-radius`, `circle-color`, and `circle-opacity` as paint-property transitions whenever the data or metric changes; Svelte drives the fade-in/out of the tooltip and a tweened count-up on the sidebar's running totals.
- **Responsive layout** — `bind:clientWidth` on the map container drives a `$effect` that calls `map.resize()`, so the canvas's internal render buffer stays correct as the window resizes; the control panel is measured the same way so `fitBounds` padding actually clears it instead of a hardcoded offset.

## Tech stack

- [SvelteKit](https://svelte.dev/docs/kit) (Svelte 5, runes)
- [Mapbox GL JS](https://docs.mapbox.com/mapbox-gl-js/guides/) — basemap, clustering, terrain hillshade
- [D3](https://d3js.org/) — `d3.geoBounds` for state zoom-to-bounds, formatting helpers
- [topojson-client](https://github.com/topojson/topojson-client) — state boundaries for the "zoom to state" control

## Setup

**1. Install dependencies**

```sh
npm install
```

**2. Get a Mapbox access token**

Sign up (free) at [account.mapbox.com](https://account.mapbox.com) and copy your default public token (`pk.…`). The free tier covers 50,000 map loads/month.

**3. Add it to `.env`**

```sh
cp .env.example .env
# then edit .env and paste your token:
# VITE_MAPBOX_TOKEN=pk.your_token_here
```

`.env` is gitignored — never commit it. Public (`pk.`) tokens ship in the client bundle by design, so restrict yours by URL in the Mapbox dashboard before deploying (Settings → Tokens → your token → URL restrictions) so nobody else can spend your quota.

**4. Regenerate the map data (only needed if the source data changes)**

```sh
node scripts/prep-cities.mjs     # US city list for zoom-dependent labels
node scripts/prep-data.mjs       # slims the IM3 atlas CSV/GeoJSON into static/data/*.json
node scripts/prep-geojson.mjs    # converts those into the GeoJSON the map actually loads
```

## Developing

```sh
npm run dev
```

## Building

```sh
npm run build
npm run preview   # serve the production build locally
```

## Deploying

This project is statically exported (`@sveltejs/adapter-static`) and deploys to GitHub Pages via a GitHub Actions workflow (`.github/workflows/deploy.yml`) on every push to `main`. See [SHIPPING.md](./SHIPPING.md) for the one-time setup (adding your Mapbox token as a repo secret, turning on Pages).
