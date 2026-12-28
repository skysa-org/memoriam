import { MAX_LEVEL } from '../progress/codec.js';
import type { PassSummary } from './pass.js';

const UP_SHARE = 0.9;
const STAY_SHARE = 0.7;

export interface Faded {
	readonly level: number;
	/** A clean pass at the top: on to the scheduler. */
	readonly learned: boolean;
}

const clamp = (level: number): number => Math.min(MAX_LEVEL, Math.max(0, level));

const step = (pass: PassSummary): number => {
	if (pass.hinted === 0 && pass.missed === 0 && pass.hesitations === 0) return 2;
	if (pass.hinted === 0 && pass.correct >= UP_SHARE) return 1;
	return pass.correct >= STAY_SHARE ? 0 : -1;
};

/**
 * A chunk's next level on the fade ladder after a pass, and whether it is now
 * learned: one clean pass at the top level (docs/ARCHITECTURE.md#practice).
 */
export const fade = (level: number, pass: PassSummary): Faded => ({
	level: clamp(level + step(pass)),
	learned: level >= MAX_LEVEL && pass.missed === 0 && pass.hinted === 0,
});
