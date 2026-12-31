// The web build's size budget: `node apps/web/scripts/size.mjs`, after
// `vite build`, from anywhere. Every figure is gzipped bytes, which is what a
// phone downloads; the shared kit's `@skysa/pwa/budget` measures the build
// against them and fails when it is over any line, so growth is a choice
// someone made in a pull request rather than something found later.
//
// Set (2026-11-04) at that day's build plus about five percent; the largest
// chunk raised to 135 kB when the engine was split into modules, then to the
// page's own line (2026-12-15) when rolldown 1.4, through vite 8.4, began
// merging the chunks the page preloads into its entry: the same code in one
// file, and less of it (260.6 kB before the page runs, down from 263.7 kB).
// Turning that merge off splits them again but puts all JavaScript and the
// page over their lines, so the page's line is the one that holds. The styles
// raised from 5.2 kB for the design pass (2026-12-22); allScripts raised from
// 300 kB to 305 kB for the inlined provider marks and sync chrome additions
// (2026-12-31). Raising one is fine when the growth is wanted; say so in the
// pull request. Plain Node.

import { fileURLToPath, URL } from 'node:url';

import { checkBudget } from '@skysa/pwa/budget';

const KB = 1000;

checkBudget({
	dist: fileURLToPath(new URL('../dist/', import.meta.url)),
	budget: {
		largestChunk: 266 * KB,
		allScripts: 305 * KB,
		pages: { 'index.html': 266 * KB },
		allStyles: 7.5 * KB,
	},
	setIn: 'apps/web/scripts/size.mjs',
});
