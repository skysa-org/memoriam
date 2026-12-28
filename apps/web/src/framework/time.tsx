import { useLatest } from '@skysa/client';
import { cell } from '@skysa/storage';
import {
	createContext,
	type ReactNode,
	use,
	useEffect,
	useState,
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
	const elapsed = useLatest(onElapsed);
	useEffect(() => {
		if (ms === undefined) return undefined;
		return clock.setTimer(() => {
			elapsed()();
		}, ms);
	}, [clock, ms, elapsed]);
};

/** Calls the latest `onDue` once the `read` reading is at or past `at`; `undefined` disarms. */
export const useAlarm = (
	at: number | undefined,
	onDue: (now: number) => void,
	read: 'wall' | 'monotonic' = 'wall'
): void => {
	const clock = useClock();
	const due = useLatest(onDue);
	useEffect(() => {
		if (at === undefined) return undefined;
		return alarm(clock, read, at, (now) => {
			due()(now);
		});
	}, [clock, read, at, due]);
};

type DueStore = Readonly<{
	clock: Clock;
	read: 'wall' | 'monotonic';
	at: number | undefined;
	subscribe: (changed: () => void) => () => void;
	isDue: () => boolean;
}>;

const dueStore = (clock: Clock, read: 'wall' | 'monotonic', at: number | undefined): DueStore => {
	const latched = cell(false);
	const isDue = (): boolean => {
		if (!latched.current && at !== undefined && clock[read]() >= at) latched.current = true;
		return latched.current;
	};
	const subscribe = (changed: () => void): (() => void) =>
		at === undefined
			? () => undefined
			: alarm(clock, read, at, () => {
					latched.current = true;
					changed();
				});
	return { clock, read, at, subscribe, isDue };
};

/** Whether the `read` reading has reached `at`, drawn again when it gets there and true from then on; false for `undefined`. */
export const useDue = (at: number | undefined, read: 'wall' | 'monotonic' = 'wall'): boolean => {
	const clock = useClock();
	const [kept, keep] = useState(() => dueStore(clock, read, at));
	const store =
		kept.clock === clock && kept.read === read && Object.is(kept.at, at)
			? kept
			: dueStore(clock, read, at);
	if (store !== kept) keep(store);
	return useSyncExternalStore(store.subscribe, store.isDue, store.isDue);
};
