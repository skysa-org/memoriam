import { cell } from '@skysa/storage';

import type { Clock } from '../../src/framework/clock.js';

type Timer = Readonly<{ id: number; at: number; cb: () => void }>;

export type FakeClock = Clock & Readonly<{ advance: (ms: number) => void }>;

/** A clock that moves only when told to; the wall reading starts at `start`, the monotonic at 0. */
export const fakeClock = (start = 0): FakeClock => {
	const elapsed = cell(0);
	const timers = cell<readonly Timer[]>([]);
	const made = cell(0);

	const next = (until: number): Timer | undefined =>
		timers.current
			.filter((timer) => timer.at <= until)
			.reduce<Timer | undefined>(
				(first, timer) => (first === undefined || timer.at < first.at ? timer : first),
				undefined
			);

	const run = (until: number): void => {
		const due = next(until);
		if (due === undefined) {
			elapsed.current = until;
			return;
		}
		elapsed.current = due.at;
		timers.current = timers.current.filter((timer) => timer.id !== due.id);
		due.cb();
		run(until);
	};

	return {
		wall: () => start + elapsed.current,
		monotonic: () => elapsed.current,
		setTimer: (cb, ms) => {
			made.current += 1;
			const id = made.current;
			timers.current = [...timers.current, { id, at: elapsed.current + Math.max(0, ms), cb }];
			return () => {
				timers.current = timers.current.filter((timer) => timer.id !== id);
			};
		},
		advance: (ms) => {
			run(elapsed.current + ms);
		},
	};
};
