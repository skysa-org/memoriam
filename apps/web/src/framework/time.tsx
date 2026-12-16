import {
	createContext,
	type ReactNode,
	use,
	useCallback,
	useEffect,
	useEffectEvent,
	useSyncExternalStore,
} from 'react';

import { alarm, browserClock, type Clock } from './clock.js';

const ClockContext = createContext<Clock>(browserClock);

export const ClockProvider = ({
	clock,
	children,
}: Readonly<{ clock: Clock; children: ReactNode }>): ReactNode => (
	<ClockContext value={clock}>{children}</ClockContext>
);

/** The clock of the nearest `ClockProvider`, or the browser's. */
export const useClock = (): Clock => use(ClockContext);

/** Calls the latest `onElapsed` once `ms` has passed; `undefined` disarms, a new `ms` re-arms. */
export const useTimeout = (ms: number | undefined, onElapsed: () => void): void => {
	const clock = useClock();
	const elapsed = useEffectEvent(onElapsed);
	useEffect(() => {
		if (ms === undefined) return undefined;
		return clock.setTimer(() => {
			elapsed();
		}, ms);
	}, [clock, ms]);
};

/** Calls the latest `onDue` once the `read` reading is at or past `at`; `undefined` disarms. */
export const useAlarm = (
	at: number | undefined,
	onDue: (now: number) => void,
	read: 'wall' | 'monotonic' = 'wall'
): void => {
	const clock = useClock();
	const due = useEffectEvent(onDue);
	useEffect(() => {
		if (at === undefined) return undefined;
		return alarm(clock, read, at, (now) => {
			due(now);
		});
	}, [clock, read, at]);
};

/** Whether the `read` reading is at or past `at`, drawn again when it gets there; false for `undefined`. */
export const useDue = (at: number | undefined, read: 'wall' | 'monotonic' = 'wall'): boolean => {
	const clock = useClock();
	const subscribe = useCallback(
		(changed: () => void) =>
			at === undefined
				? () => undefined
				: alarm(clock, read, at, () => {
						changed();
					}),
		[clock, read, at]
	);
	const isDue = useCallback(() => at !== undefined && clock[read]() >= at, [clock, read, at]);
	return useSyncExternalStore(subscribe, isDue, isDue);
};
