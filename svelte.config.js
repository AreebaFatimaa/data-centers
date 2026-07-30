import adapter from '@sveltejs/adapter-static';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	compilerOptions: {
		// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
		runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
	},
	kit: {
		// Static export for GitHub Pages — there's no server-rendered route in
		// this app, everything fetches from /static at runtime.
		adapter: adapter({
			pages: 'build',
			assets: 'build',
			fallback: undefined,
			strict: true
		}),
		// GitHub Pages serves project sites from /<repo-name>/, not the domain
		// root. The deploy workflow sets BASE_PATH; it's empty for local dev
		// and preview so `npm run dev` still serves from /.
		paths: {
			base: process.env.BASE_PATH ?? ''
		}
	}
};

export default config;
