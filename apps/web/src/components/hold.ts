import { useRef, useState } from 'react';

// docs/ARCHITECTURE.md#notices-timing
const TOUCH_ECHO_MS = 1000;

export type Hold = Readonly<{
	/** Whether the pointer rests on it or the focus is in it. */
	held: boolean;
	/** For the element that holds: its pointer, touch and focus listeners. */
	holdProps: Readonly<{
		onTouchStart: () => void;
		onMouseEnter: () => void;
		onMouseLeave: () => void;
		onFocus: () => void;
		onBlur: () => void;
	}>;
}>;

/**
 * What stops a notice's clock: the pointer resting on it, or the focus in it. A
 * button that vanishes as it is reached for is worse than none.
 *
 * The two are kept apart, since either can end while the other goes on: focus
 * tabbing out must not start the clock under a pointer still resting there. And
 * a touch is not a pointer resting anywhere: it sends a `mouseenter` and never
 * the `mouseleave`, which held the notice up for good.
 */
export const useHold = (): Hold => {
	const [hovered, setHovered] = useState(false);
	const [focused, setFocused] = useState(false);
	const touchedAt = useRef(0);
	return {
		held: hovered || focused,
		holdProps: {
			onTouchStart: () => {
				touchedAt.current = Date.now();
			},
			onMouseEnter: () => {
				if (Date.now() - touchedAt.current > TOUCH_ECHO_MS) setHovered(true);
			},
			onMouseLeave: () => {
				setHovered(false);
			},
			onFocus: () => {
				setFocused(true);
			},
			onBlur: () => {
				setFocused(false);
			},
		},
	};
};
