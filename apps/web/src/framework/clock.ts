import { setTimer } from '@skysa/client';
import { cell } from '@skysa/storage';

/** Stops what was started; once it has run, calling it does nothing. */
export type Cancel = () => void;

export type Clock = Readonly<{
	/** Milliseconds since the epoch, as `Date.now()`: it can step when the user's clock is set. */
	wall: () => number;
	/** Milliseconds from `performance.now()`, which never steps back. */
	monotonic: () => number;
	setTimer: (cb: () => void, ms: number) => Cancel;
}>;

export const browserClock: Clock = {
	wall: () => Date.now(),
	monotonic: () => performance.now(),
	setTimer,
};

const LONGEST_DELAY_MS = 2 ** 31 - 1;

/** Runs `run` once the `read` reading is at or past `at`, however far off that is. */
export const alarm = (
	clock: Clock,
	read: 'wall' | 'monotonic',
	at: number,
	run: (now: number) => void
): Cancel => {
	const armed = cell<Cancel>(() => undefined);
	const arm = (): void => {
		const delay = Math.min(Math.max(0, at - clock[read]()), LONGEST_DELAY_MS);
		armed.current = clock.setTimer(() => {
			const now = clock[read]();
			if (now < at) {
				arm();
				return;
			}
			run(now);
		}, delay);
	};
	arm();
	return () => {
		armed.current();
	};
};

export const TIMED_OUT: unique symbol = Symbol('timed out');

/** `work`'s result, or `TIMED_OUT` if `ms` milliseconds pass first. */
export const within = async <T>(
	clock: Clock,
	work: Promise<T>,
	ms: number
): Promise<T | typeof TIMED_OUT> => {
	const timer = cell<Cancel>(() => undefined);
	const late = new Promise<typeof TIMED_OUT>((resolve) => {
		timer.current = clock.setTimer(() => {
			resolve(TIMED_OUT);
		}, ms);
	});
	try {
		return await Promise.race([work, late]);
	} finally {
		timer.current();
	}
};

/** Resolves in a later task, letting the browser draw and handle input first. */
export const yieldToMain = (): Promise<void> =>
	new Promise((resolve) => {
		const { port1, port2 } = new MessageChannel();
		port1.addEventListener(
			'message',
			() => {
				port1.close();
				resolve();
			},
			{ once: true }
		);
		port1.start();
		port2.postMessage(null);
	});
