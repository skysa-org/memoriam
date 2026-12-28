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
 * What a pass over a chunk being learned does to its progress. A chunk learned is
 * first due the next day, after sleep; one relearned after a lapse keeps the day
 * its review gave it, and the day it was first learned.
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
			...(faded.learned && before?.due === undefined
				? { due: addDays(localDay(now), 1), learned: localDay(now) }
				: {}),
		},
		faded,
		summary,
	};
};

/** Whether a chunk has been learned, and is the scheduler's now. */
export const isLearned = (progress: ChunkProgress | undefined): boolean =>
	progress?.due !== undefined;
