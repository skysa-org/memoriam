import { createStore } from '@skysa/client';
import { type ReactNode, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

const slot = createStore<HTMLElement | null>(null);

/**
 * For the column of what floats over the screens (`.overlays`): makes it the
 * place `InOverlays` draws into, while it is on the page.
 */
export const overlaySlotRef = (element: HTMLElement | null): (() => void) | undefined => {
	if (element === null) return undefined;
	slot.set(element);
	return () => {
		if (slot.get() === element) slot.set(null);
	};
};

/**
 * Draws its children at the end of the column of what floats over the screens,
 * so they take their place among the rest; where there is no column, as when
 * the layout itself has failed, in place.
 */
export const InOverlays = ({ children }: Readonly<{ children: ReactNode }>) => {
	const column = useSyncExternalStore(slot.subscribe, slot.get);
	return column === null ? children : createPortal(children, column);
};
