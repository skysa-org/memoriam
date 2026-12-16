import { useCallback, useInsertionEffect, useRef } from 'react';

/**
 * A temporary local copy of the shared kit's primitives, replaced by the import from `@skysa/*` once the kit v1.2.0 (`@skysa/eslint-config` 1.2.0) is released; nothing is added to this file.
 * `setTimer` runs `cb` once after `ms` milliseconds and returns what cancels it.
 */
export const setTimer = (cb: () => void, ms: number): (() => void) => {
	const id = setTimeout(cb, ms);
	return () => {
		clearTimeout(id);
	};
};

/** Resolves once `ms` milliseconds have passed. */
export const sleep = (ms: number): Promise<void> =>
	new Promise((resolve) => {
		setTimer(resolve, ms);
	});

/** Runs `cb` once the current task's synchronous code is done, before any timer. */
export const afterThis = (cb: () => void): void => {
	queueMicrotask(cb);
};

/** One getter for the life of the component, returning the value from the last commit: call it where the value is used, never during render, and never in an effect's cleanup, which would read the value coming in rather than the one it cleans up after. */
export const useLatest = <T>(value: T): (() => T) => {
	const latest = useRef(value);
	useInsertionEffect(() => {
		latest.current = value;
	}, [value]);
	return useCallback(() => latest.current, []);
};
