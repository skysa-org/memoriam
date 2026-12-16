import { describe, expect, it, vi } from 'vitest';

import {
	alarm,
	browserClock,
	type Clock,
	TIMED_OUT,
	within,
	yieldToMain,
} from '../../src/framework/clock.js';
import { fakeClock } from '../support/fakeClock.js';

const LONGEST = 2 ** 31 - 1;
const YEAR = 365 * 24 * 60 * 60 * 1000;

describe('the browser clock', () => {
	it('reads the wall from Date.now and the monotonic reading from performance.now', () => {
		const before = Date.now();
		const wall = browserClock.wall();
		expect(wall).toBeGreaterThanOrEqual(before);
		expect(browserClock.monotonic()).toBeLessThan(wall);
	});
});

describe('alarm', () => {
	it('fires once the reading reaches the time, with the reading', () => {
		const clock = fakeClock(1_000);
		const run = vi.fn();
		alarm(clock, 'wall', 1_500, run);

		clock.advance(499);
		expect(run).not.toHaveBeenCalled();
		clock.advance(1);
		expect(run).toHaveBeenCalledExactlyOnceWith(1_500);
		clock.advance(10_000);
		expect(run).toHaveBeenCalledOnce();
	});

	it('fires on the monotonic reading when asked', () => {
		const clock = fakeClock(1_000_000);
		const run = vi.fn();
		alarm(clock, 'monotonic', 200, run);

		clock.advance(200);

		expect(run).toHaveBeenCalledExactlyOnceWith(200);
	});

	it('fires in a later task for a time already past, never at once', () => {
		const clock = fakeClock(5_000);
		const run = vi.fn();
		alarm(clock, 'wall', 1_000, run);
		expect(run).not.toHaveBeenCalled();

		clock.advance(0);

		expect(run).toHaveBeenCalledExactlyOnceWith(5_000);
	});

	it('does not fire early for a time past the longest delay a timer takes', () => {
		const clock = fakeClock();
		const delays: number[] = [];
		const counting: Clock = {
			...clock,
			setTimer: (cb, ms) => {
				delays.push(ms);
				return clock.setTimer(cb, ms);
			},
		};
		const run = vi.fn();
		alarm(counting, 'wall', YEAR, run);

		clock.advance(LONGEST);
		expect(run).not.toHaveBeenCalled();
		clock.advance(YEAR - LONGEST - 1);
		expect(run).not.toHaveBeenCalled();
		clock.advance(1);

		expect(run).toHaveBeenCalledExactlyOnceWith(YEAR);
		expect(Math.max(...delays)).toBe(LONGEST);
	});

	it('arms again when woken before the time', () => {
		const clock = fakeClock();
		const early: Clock = {
			...clock,
			setTimer: (cb, ms) => clock.setTimer(cb, ms / 2),
		};
		const run = vi.fn();
		alarm(early, 'wall', 1_000, run);

		clock.advance(500);
		expect(run).not.toHaveBeenCalled();
		clock.advance(499);
		expect(run).not.toHaveBeenCalled();
		clock.advance(1);

		expect(run).toHaveBeenCalledExactlyOnceWith(1_000);
	});

	it('does not fire once cancelled, whichever timer is armed', () => {
		const clock = fakeClock();
		const run = vi.fn();
		const cancel = alarm(clock, 'wall', LONGEST + 10, run);

		clock.advance(LONGEST);
		cancel();
		clock.advance(LONGEST);

		expect(run).not.toHaveBeenCalled();
	});
});

describe('within', () => {
	it('is the work’s result when it settles first, and cancels its timer', async () => {
		const clock = fakeClock();
		const cancelled = vi.fn();
		const watching: Clock = {
			...clock,
			setTimer: (cb, ms) => {
				const cancel = clock.setTimer(cb, ms);
				return () => {
					cancelled();
					cancel();
				};
			},
		};

		await expect(within(watching, Promise.resolve('done'), 100)).resolves.toBe('done');
		expect(cancelled).toHaveBeenCalled();
	});

	it('is TIMED_OUT when the time runs out first', async () => {
		const clock = fakeClock();
		const result = within(clock, new Promise<string>(() => undefined), 100);

		clock.advance(100);

		await expect(result).resolves.toBe(TIMED_OUT);
	});

	it('rejects when the work does', async () => {
		const clock = fakeClock();
		const failure = new Error('refused');

		await expect(within(clock, Promise.reject(failure), 100)).rejects.toBe(failure);
		clock.advance(100);
	});
});

describe('yieldToMain', () => {
	it('resolves in a later task', async () => {
		const order: string[] = [];
		const yielded = yieldToMain().then(() => order.push('yielded'));
		await Promise.resolve();
		order.push('microtask');

		await yielded;

		expect(order).toEqual(['microtask', 'yielded']);
	});
});
