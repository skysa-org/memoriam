import type { PassSummary } from './pass.js';

export type Grade = 'again' | 'hard' | 'good' | 'easy';

const AGAIN_SHARE = 0.15;
const SHORT_WORDS = 10;
const SHORT_AGAIN = 2;

export interface GradeOptions {
	/** A review of a learned chunk, which alone can be Easy. */
	readonly review: boolean;
	/** The pass was left before its last word. */
	readonly abandoned?: boolean;
	/** The typist's usual median time per word; none yet, and nothing is Easy. */
	readonly usualMs?: number;
}

const failed = (pass: PassSummary): boolean =>
	pass.hinted > 0 ||
	pass.missed > AGAIN_SHARE * pass.words ||
	(pass.words < SHORT_WORDS && pass.missed >= SHORT_AGAIN);

/**
 * A pass's grade for the scheduler, worked out from how it went and never asked
 * of the typist. Hard is a pass, as FSRS means it; Again is a failure to recall
 * (docs/ARCHITECTURE.md#scheduling).
 */
export const grade = (pass: PassSummary, { review, abandoned, usualMs }: GradeOptions): Grade => {
	if (abandoned === true || failed(pass)) return 'again';
	if (pass.missed > 0 || pass.hesitations >= 2) return 'hard';
	const fluent =
		pass.hesitations === 0 &&
		usualMs !== undefined &&
		pass.medianMs !== undefined &&
		pass.medianMs <= usualMs;
	return review && fluent ? 'easy' : 'good';
};
