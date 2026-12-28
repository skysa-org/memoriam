import { cell } from '@skysa/storage';
import { useState } from 'react';

/** A ref callback that focuses its element as it is attached. */
export const focusOnMount = (element: HTMLElement | null): void => {
	element?.focus();
};

/** A ref callback that focuses the first enabled button or link inside, or else the container. */
export const focusFirstOnMount = (container: HTMLElement | null): void => {
	if (container === null) return;
	(container.querySelector<HTMLElement>('button:not(:disabled), a') ?? container).focus();
};

/** A ref callback that selects its field's text as it is attached. */
export const selectOnMount = (field: HTMLInputElement | null): void => {
	field?.select();
};

/** A ref callback that scrolls its element into view as it is attached. */
export const scrollIntoViewOnMount = (element: HTMLElement | null): void => {
	element?.scrollIntoView({ block: 'nearest' });
};

export type Focusable<T extends HTMLElement> = Readonly<{
	/** The same function for the life of the component, so React attaches it once. */
	ref: (element: T | null) => void;
	focus: () => void;
}>;

const selectable = (element: HTMLElement): element is HTMLInputElement | HTMLTextAreaElement =>
	element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;

/** A ref for an element focused from a handler, and focused or selected as it is attached when asked. */
export const useFocusable = <T extends HTMLElement>(
	options: Readonly<{ onMount?: 'focus' | 'select' | undefined }> = {}
): Focusable<T> => {
	const [focusable] = useState((): Focusable<T> => {
		const held = cell<T | null>(null);
		const { onMount } = options;
		return {
			ref: (element) => {
				held.current = element;
				if (element === null) return;
				if (onMount === 'focus') element.focus();
				if (onMount === 'select' && selectable(element)) element.select();
			},
			focus: () => {
				held.current?.focus();
			},
		};
	});
	return focusable;
};
