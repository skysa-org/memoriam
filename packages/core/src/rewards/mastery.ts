import { daysBetween, localDay } from '../day.js';
import type { ChunkedPassage } from '../passage/chunk.js';
import { type ChunkProgress, MAX_LEVEL, type Progress } from '../progress/codec.js';
import { recall } from '../schedule/fsrs.js';

const MASTERED_STABILITY = 21;

export interface Measure {
	readonly words: number;
	/** Words in chunks learned and not since forgotten. */
	readonly learnedWords: number;
	/** `learnedWords` over `words`: 0 to 1. */
	readonly mastery: number;
	/** Mean recall now of the chunks learned, by their words: 0 to 1; none before any is learned. */
	readonly health?: number;
	/** Every chunk learned. */
	readonly learned: boolean;
	readonly mastered: boolean;
	/** The day the last of its chunks was first learned, if every chunk is learned and kept up. */
	readonly heldSince?: string;
}

const learned = (entry: ChunkProgress | undefined): boolean =>
	entry?.due !== undefined && entry.level >= MAX_LEVEL;

/**
 * How well a passage is known, from its own progress and nothing else
 * (docs/ARCHITECTURE.md#rewards).
 */
export const measure = (chunked: ChunkedPassage, progress: Progress, now: Date): Measure => {
	const today = localDay(now);
	const chunks = chunked.chunks.map((chunk) => ({
		words: chunk.end - chunk.start,
		entry: progress.chunks.get(chunk.key),
	}));
	const words = chunks.reduce((sum, chunk) => sum + chunk.words, 0);
	const learnedWords = chunks
		.filter((chunk) => learned(chunk.entry))
		.reduce((sum, chunk) => sum + chunk.words, 0);
	const recalled = chunks.flatMap((chunk) => {
		const chance = chunk.entry === undefined ? undefined : recall(chunk.entry, now);
		return chance === undefined ? [] : [{ words: chunk.words, chance }];
	});
	const recalledWords = recalled.reduce((sum, each) => sum + each.words, 0);
	const health =
		recalledWords === 0
			? undefined
			: recalled.reduce((sum, each) => sum + each.chance * each.words, 0) / recalledWords;
	const all = chunks.length > 0 && chunks.every((chunk) => learned(chunk.entry));
	const keptUp = all && chunks.every((chunk) => (chunk.entry?.due ?? '') >= today);
	const days = chunks.map((chunk) => chunk.entry?.learned);
	const heldSince =
		keptUp && days.every((day) => day !== undefined)
			? days.reduce<string>((latest, day) => (day > latest ? day : latest), '')
			: undefined;
	return {
		words,
		learnedWords,
		mastery: words === 0 ? 0 : learnedWords / words,
		...(health === undefined ? {} : { health }),
		learned: all,
		mastered:
			all && chunks.every((chunk) => (chunk.entry?.stability ?? 0) >= MASTERED_STABILITY),
		...(heldSince === undefined ? {} : { heldSince }),
	};
};

/** How many days a passage has been held, kept up, by `today`; none if it is not. */
export const daysHeld = (passage: Measure, today: string): number | undefined =>
	passage.heldSince === undefined ? undefined : daysBetween(passage.heldSince, today);
