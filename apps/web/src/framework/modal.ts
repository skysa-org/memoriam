import {
	type MouseEvent,
	type PointerEvent,
	type RefObject,
	useCallback,
	useEffect,
	useRef,
	useState,
} from 'react';

import { useLatest } from './kit.js';

export type ModalOptions = Readonly<{
	/** Called on Escape, whose default is prevented. */
	onCancel?: (() => void) | undefined;
	/** The elements Tab and Shift+Tab cycle through inside the dialog; without it Tab is left alone. */
	stops?: string | undefined;
	/** Where the focus goes as the dialog does; otherwise to what had it as the dialog was first drawn. */
	returnFocus?: RefObject<HTMLElement | null> | undefined;
	/** Give the focus back only if nothing took it as the dialog went. */
	onlyIfLost?: boolean | undefined;
	/** Called on a press begun and let go on the backdrop. */
	onPressOutside?: (() => void) | undefined;
}>;

export type Modal = Readonly<{
	/** For the dialog element: hears Escape and Tab, as a listener of its own. */
	dialogRef: (element: HTMLElement | null) => (() => void) | undefined;
	backdropProps: Readonly<{
		onPointerDown: (event: PointerEvent<HTMLElement>) => void;
		onPointerUp: (event: PointerEvent<HTMLElement>) => void;
		onClick: (event: MouseEvent<HTMLElement>) => void;
	}>;
}>;

const cycle = (dialog: HTMLElement, event: KeyboardEvent, stops: string): void => {
	const elements = [...dialog.querySelectorAll<HTMLElement>(stops)];
	const at = elements.indexOf(document.activeElement as HTMLElement);
	const next = (at + (event.shiftKey ? -1 : 1) + elements.length) % elements.length;
	event.preventDefault();
	elements[next]?.focus();
};

/** What a dialog drawn over the page does with Escape, Tab, a press outside it, and the focus as it goes. */
export const useModal = ({
	onCancel,
	stops,
	returnFocus,
	onlyIfLost = false,
	onPressOutside,
}: ModalOptions): Modal => {
	const [back] = useState(() => ({
		opener: document.activeElement,
		to: returnFocus,
		onlyIfLost,
	}));
	useEffect(() => {
		const target = back.to?.current ?? back.opener;
		return () => {
			const now = document.activeElement;
			if (back.onlyIfLost && now !== null && now !== document.body) return;
			if (target instanceof HTMLElement && target.isConnected) target.focus();
		};
	}, [back]);

	const keys = useLatest({ onCancel, stops });
	const dialogRef = useCallback(
		(dialog: HTMLElement | null) => {
			if (dialog === null) return undefined;
			const onKey = (event: KeyboardEvent): void => {
				const { onCancel: cancel, stops: within } = keys.current;
				if (event.key === 'Escape' && cancel !== undefined) {
					event.preventDefault();
					cancel();
					return;
				}
				if (event.key === 'Tab' && within !== undefined) cycle(dialog, event, within);
			};
			dialog.addEventListener('keydown', onKey);
			return () => {
				dialog.removeEventListener('keydown', onKey);
			};
		},
		[keys]
	);

	const began = useRef(false);

	return {
		dialogRef,
		backdropProps: {
			onPointerDown: (event) => {
				began.current = event.target === event.currentTarget;
			},
			onPointerUp: (event) => {
				if (event.target !== event.currentTarget) began.current = false;
			},
			onClick: (event) => {
				const outside = began.current && event.target === event.currentTarget;
				began.current = false;
				if (outside) onPressOutside?.();
			},
		},
	};
};
