import { useCallback, useMemo, useSyncExternalStore } from 'react';

/**
 * A finger rather than a mouse: where typing raises an on-screen keyboard
 * (docs/ARCHITECTURE.md#window-queries).
 */
export const COARSE_POINTER = '(pointer: coarse)';

const noSubscription = () => () => undefined;

/**
 * Whether `query` matches, and a re-render whenever that changes.
 *
 * Read synchronously on the first render, so the first frame is already the
 * right layout rather than the default one corrected a frame later.
 */
export const useMediaQuery = (query: string): boolean => {
	const media = useMemo(
		() =>
			typeof window === 'undefined' || typeof window.matchMedia !== 'function'
				? undefined
				: window.matchMedia(query),
		[query]
	);

	const subscribe = useCallback(
		(changed: () => void) => {
			if (media === undefined) return noSubscription();
			media.addEventListener('change', changed);
			return () => {
				media.removeEventListener('change', changed);
			};
		},
		[media]
	);

	const matches = useCallback(() => media?.matches ?? false, [media]);

	return useSyncExternalStore(subscribe, matches);
};
