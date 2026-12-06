import type { Refusal, SchedulerStatus } from '@skysa/client';
import { describe, expect, it } from 'vitest';

import { needsReconnect } from '../src/sync/status.js';

/**
 * Connect again is the scheduler's refusal, not the words of an error.
 * The kit spells "authorization required" in more than one place, and
 * rewording either used to hide the button (memoriam#38).
 */

const status = (partial: Partial<SchedulerStatus>): SchedulerStatus => ({
	phase: 'attention',
	conflicts: [],
	...partial,
});

const RECONNECTS = ['credential_required', 'credential_revoked', 'reauthorize_required'] as const;

const LEAVES = [
	'not_entitled',
	'not_found',
	'forbidden_origin',
] as const satisfies readonly Refusal[];

describe('needsReconnect', () => {
	it('is the three refusals connecting the account again answers, while attention is what stands', () => {
		RECONNECTS.forEach((refusal) => {
			expect(needsReconnect(status({ refusal }))).toBe(true);
		});
		expect(
			needsReconnect(status({ refusal: 'credential_revoked', error: 'something else' }))
		).toBe(true);
	});

	it('is not another refusal, nor one of those while a run is going on', () => {
		LEAVES.forEach((refusal) => {
			expect(needsReconnect(status({ refusal }))).toBe(false);
		});
		expect(needsReconnect(status({ phase: 'syncing', refusal: 'credential_required' }))).toBe(
			false
		);
		expect(needsReconnect(status({ phase: 'retrying', refusal: 'reauthorize_required' }))).toBe(
			false
		);
		expect(needsReconnect(status({ phase: 'idle' }))).toBe(false);
	});

	it('is not the English words of an error, however they are spelled', () => {
		expect(needsReconnect(status({ error: 'authorization required' }))).toBe(false);
		expect(needsReconnect(status({ error: 'sign in again' }))).toBe(false);
		expect(needsReconnect(status({ error: 'quota' }))).toBe(false);
	});
});
