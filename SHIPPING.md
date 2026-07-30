# Shipping this project (GitHub Pages + Actions)

Everything the workflow needs is already in the repo (`.github/workflows/deploy.yml`, static adapter config). These are the steps only you can do — they need your GitHub login and your Mapbox account.

## 1. Add your Mapbox token as a repo secret

The build needs `VITE_MAPBOX_TOKEN` at build time, but it can't come from your local `.env` (that file never leaves your machine — it's gitignored on purpose).

1. Go to your repo on GitHub → **Settings → Secrets and variables → Actions**
2. **New repository secret**
3. Name: `VITE_MAPBOX_TOKEN`
4. Value: your Mapbox public token (the same `pk.…` value that's in your local `.env`)

## 2. Turn on GitHub Pages, source = GitHub Actions

1. Repo → **Settings → Pages**
2. Under **Build and deployment → Source**, choose **GitHub Actions** (not "Deploy from a branch")

That's it for the Pages side — you're not picking a branch or folder, because the workflow deploys directly.

## 3. Commit and push

From `data-centers/`:

```sh
git add .
git status   # confirm .env is NOT listed — it must stay local-only
git commit -m "Add static export + GitHub Actions deploy to Pages"
git push origin main
```

## 4. Watch it deploy

1. Repo → **Actions** tab — you'll see the "Deploy to GitHub Pages" run start automatically on the push.
2. It has two jobs, `build` then `deploy` — takes about a minute total.
3. When it's green, your site is live at:

   **`https://AreebaFatimaa.github.io/data-centers/`**

   (Note the trailing slash — that's the actual base path GitHub Pages serves this repo from.)

Every future push to `main` re-deploys automatically — no manual rebuild step, ever.

## 5. Restrict your Mapbox token

Now that you have a real URL: [account.mapbox.com](https://account.mapbox.com) → Tokens → your token → **URL restrictions** → add `https://areebafatimaa.github.io/*`. This stops anyone else from using your token's free-tier quota even though it's visible in the deployed JS bundle (public `pk.` tokens are meant to be client-visible — the restriction is what actually protects your quota).

## 6. Verify it for real

Open the live URL and re-run the same checks from earlier: cluster clicks zoom in, the +/− zoom buttons work, tooltips show on hover, resizing the window doesn't blank the map, and switching growth scenarios updates the clusters. A static export + a subpath deploy is a different environment than your local dev server, so don't assume it's identical until you've clicked through it once live.

## What changed in the repo to make this possible

- `svelte.config.js`: swapped `adapter-auto` → `adapter-static` (this app has no server routes — everything's a client fetch from `/static` — so a static export is a correct fit, not a workaround), and set `paths.base` from a `BASE_PATH` env var so the app knows it's served from `/data-centers/` rather than the domain root.
- `src/routes/+layout.js`: `export const prerender = true` — required by `adapter-static`, since it needs every route's HTML generated at build time.
- `src/routes/+page.svelte`: the four `d3.json(...)` calls that load map data now prefix the URL with `${base}` from `$app/paths`. These are plain `fetch`-style calls SvelteKit doesn't know about, so without this fix they'd 404 once the site isn't served from the domain root.
- `.github/workflows/deploy.yml`: on every push to `main`, builds with your `VITE_MAPBOX_TOKEN` secret and `BASE_PATH` set to `/<repo-name>`, then deploys the `build/` output straight to Pages.
