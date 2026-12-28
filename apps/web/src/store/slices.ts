import { cell } from '@skysa/storage';

import { yieldToMain } from '../framework/clock.js';

// docs/ARCHITECTURE.md#work-in-slices
const SLICE_MS = 8;

const SLICE_ITEMS = 256;

/**
 * `work` done to every item from `from` on, in order, the thread handed back
 * after each `SLICE_MS`, or `SLICE_ITEMS`. The first slice is done before this
 * returns, so a handful of items is done at once.
 */
export const eachInSlices = async <T>(
	items: readonly T[],
	work: (item: T) => void,
	from = 0
): Promise<void> => {
	const until = performance.now() + SLICE_MS;
	const next = cell(from);
	items.slice(from, from + SLICE_ITEMS).some((item) => {
		work(item);
		next.current += 1;
		return performance.now() >= until;
	});
	if (next.current >= items.length) return;
	await yieldToMain();
	await eachInSlices(items, work, next.current);
};
