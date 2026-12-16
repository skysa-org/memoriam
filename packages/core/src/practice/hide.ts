import { randoms } from './random.js';

/** How a word is shown on a pass. */
export type Shown = 'word' | 'placeholder' | 'bare';

/** The share of a chunk's words hidden at each level. */
export const HIDDEN_SHARE: readonly number[] = [0, 0.25, 0.5, 0.75, 1, 1];

const MAX_RUN: Readonly<Record<number, number>> = { 1: 2, 2: 3 };

/** A pass this session, as hiding needs it. */
export interface PastPass {
	/** The words that were not shown. */
	readonly hidden: readonly boolean[];
	readonly missed: readonly boolean[];
}

export interface HideInput {
	readonly level: number;
	/** The same seed, with the same history and misses, hides the same words. */
	readonly seed: number;
	/** This session's earlier passes over the chunk, oldest first. */
	readonly history: readonly PastPass[];
	/** Each word's misses over all time, as `progress` keeps them. */
	readonly misses?: readonly number[];
}

const runThrough = (hidden: readonly boolean[], at: number): number => {
	const before = hidden
		.slice(0, at)
		.reverse()
		.findIndex((each) => !each);
	const after = hidden.slice(at + 1).findIndex((each) => !each);
	return (before === -1 ? at : before) + 1 + (after === -1 ? hidden.length - at - 1 : after);
};

const someHidden = (
	count: number,
	{ level, seed, history, misses = [] }: HideInput,
	shownOnce: readonly boolean[]
): boolean[] => {
	const last = history.at(-1);
	const before = history.at(-2);
	const owed = Array.from(
		{ length: count },
		(_, at) => before?.missed[at] === true && last?.missed[at] !== true
	);
	const times = Array.from(
		{ length: count },
		(_, at) => history.filter((pass) => pass.hidden[at] === true).length
	);
	const draws = randoms(seed, count);
	const order = Array.from({ length: count }, (_, at) => at)
		.filter((at) => !owed[at] && !shownOnce[at])
		.map((at) => ({
			at,
			turn: times[at] ?? 0,
			key: (draws[at] ?? 0) ** (1 + (misses[at] ?? 0)),
		}))
		.sort((a, b) => a.turn - b.turn || b.key - a.key);
	const target = Math.min(count, Math.max(1, Math.round((HIDDEN_SHARE[level] ?? 1) * count)));
	const run = MAX_RUN[level] ?? count;
	return order.reduce<boolean[]>((hidden, { at }) => {
		if (hidden.filter(Boolean).length >= target || runThrough(hidden, at) > run) {
			return hidden;
		}
		return hidden.map((each, n) => each || n === at);
	}, owed);
};

/**
 * How each of a chunk's `count` words is shown on a pass
 * (docs/ARCHITECTURE.md#hiding-order).
 */
export const hideWords = (count: number, input: HideInput): Shown[] => {
	const { level, history } = input;
	if (level <= 0) return Array.from({ length: count }, () => 'word');
	if (level >= HIDDEN_SHARE.length - 1) return Array.from({ length: count }, () => 'bare');
	const shownOnce = Array.from({ length: count }, (_, at) => history.at(-1)?.missed[at] === true);
	const hidden =
		HIDDEN_SHARE[level] === 1
			? shownOnce.map((each) => !each)
			: someHidden(count, input, shownOnce);
	return hidden.map((each) => (each ? 'placeholder' : 'word'));
};
