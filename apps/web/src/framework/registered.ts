import { useLatest } from '@skysa/client';
import { useEffect, useLayoutEffect } from 'react';

export type Registrar<T> = Readonly<{ register: (entry: T) => () => void }>;

/** Registers `entry` after the render, again when either identity changes, and unregisters on unmount. */
export const useRegistered = <T>(registrar: Registrar<T> | undefined, entry: T): void => {
	useEffect(() => registrar?.register(entry), [registrar, entry]);
};

/** As `useRegistered`, in the layout phase, before the browser draws. */
export const useRegisteredInLayout = <T>(registrar: Registrar<T> | undefined, entry: T): void => {
	useLayoutEffect(() => registrar?.register(entry), [registrar, entry]);
};

/** One listener on `window` for as long as the component is drawn, calling the latest `handler`. */
export const useWindowEvent = <K extends 'keydown'>(
	type: K,
	handler: (event: WindowEventMap[K]) => void
): void => {
	const handle = useLatest(handler);
	useEffect(() => {
		const listener = (event: WindowEventMap[K]): void => {
			handle()(event);
		};
		window.addEventListener(type, listener);
		return () => {
			window.removeEventListener(type, listener);
		};
	}, [type, handle]);
};
