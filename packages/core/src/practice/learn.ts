import { addDays, instant, localDay } from '../day.js';
import type { ChunkProgress } from '../progress/codec.js';
import { fade, type Faded } from './fade.js';
import { type PassSummary, summarize, tallyMisses } from './pass.js';
import type { WordResult } from './typing.js';

export interface LearnedPass {
	readonly progress: ChunkProgress;
	readonly faded: Faded;
	readonly summary: PassSummary;
}

/**
 * What a pass over a chunk being learnt does to its progress. A chunk learnt is
 * first due the next day, after sleep; one relearnt after a lapse keeps the day
 * its review gave it, and the day it was first learnt.
 */
export const learningPass = (
	before: ChunkProgress | undefined,
	results: readonly WordResult[],
	now: Date
): LearnedPass => {
	const summary = summarize(results);
	const faded = fade(before?.level ?? 0, summary);
	const misses = tallyMisses(before?.misses, results);
	const { misses: _, ...kept } = before ?? { level: 0 };
	return {
		progress: {
			...kept,
			level: faded.level,
			reviewed: instant(now),
			...(misses === undefined ? {} : { misses }),
			...(faded.learnt && before?.due === undefined
				? { due: addDays(localDay(now), 1), learnt: localDay(now) }
				: {}),
		},
		faded,
		summary,
	};
};

/** Whether a chunk has been learnt, and is the scheduler's now. */
export const isLearnt = (progress: ChunkProgress | undefined): boolean =>
	progress?.due !== undefined;
