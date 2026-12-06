import type { Refusal, SchedulerStatus } from '@skysa/client';
import { describe, expect, it } from 'vitest';

import { needsReconnect } from '../src/sync/status.js';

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

	it('reconnects when the scheduler reports authorization required without a refusal', () => {
		expect(
			needsReconnect(status({ phase: 'attention', error: 'authorization required' }))
		).toBe(true);
	});

	it('limits the authorization error fallback to attention statuses without a refusal', () => {
		expect(
			needsReconnect(status({ refusal: 'not_found', error: 'authorization required' }))
		).toBe(false);
		expect(needsReconnect(status({ phase: 'retrying', error: 'authorization required' }))).toBe(
			false
		);
		expect(needsReconnect(status({ error: 'sign in again' }))).toBe(false);
		expect(needsReconnect(status({ error: 'quota' }))).toBe(false);
	});
});
