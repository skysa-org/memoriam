import { useEffect, useRef, useState } from 'react';

import { t } from '../i18n/t.js';
import { DismissButton } from './ui/Toast.js';
import { usePressAway } from './ui/usePressAway.js';

/**
 * How long a delete can be taken back from here. Long enough to notice what has
 * gone and reach for the button.
 */
const UNDO_WINDOW_MS = 10_000;

/** How soon after a touch a `mouseenter` is the touch's own, and not a mouse. */
const TOUCH_ECHO_MS = 1000;

export interface UndoNoticeProps {
	/** What was done: `“Psalm 23” deleted.` */
	message: string;
	onUndo: () => void;
	onDismiss: () => void;
}

/**
 * What was just deleted, with the way back. Deleting a passage is one click and
 * asks nothing first, so this is the whole of its safety. Ported from
 * skysa-notes' `DeletedNotice`.
 *
 * A status, not an alert, and it takes no focus: the user deleted on purpose and
 * is already doing the next thing. It is in the tab order for whoever wants it,
 * and the clock stops while it holds the pointer or the focus — a button that
 * vanishes as it is reached for is worse than none.
 *
 * It also goes when the user presses anywhere else on the page (not inside a
 * modal dialog over it), as a toast does. Pointers only: a key pressed
 * elsewhere is how a keyboard reaches Undo by tabbing to it.
 */
export const UndoNotice = ({ message, onUndo, onDismiss }: UndoNoticeProps) => {
	const card = useRef<HTMLDivElement>(null);
	const [hovered, setHovered] = useState(false);
	const [focused, setFocused] = useState(false);
	const touchedAt = useRef(0);
	const held = hovered || focused;
	useEffect(() => {
		if (held) return undefined;
		const timer = setTimeout(onDismiss, UNDO_WINDOW_MS);
		return () => {
			clearTimeout(timer);
		};
	}, [held, onDismiss]);

	usePressAway(
		[card],
		() => {
			onDismiss();
		},
		{ ignoreModals: true }
	);

	return (
		<div
			ref={card}
			className="toast"
			role="status"
			onTouchStart={() => {
				touchedAt.current = Date.now();
			}}
			onMouseEnter={() => {
				// The one a touch sends follows it at once; a mouse on the same
				// device, later, is a pointer that does rest here.
				if (Date.now() - touchedAt.current > TOUCH_ECHO_MS) setHovered(true);
			}}
			onMouseLeave={() => {
				setHovered(false);
			}}
			onFocus={() => {
				setFocused(true);
			}}
			onBlur={() => {
				setFocused(false);
			}}
		>
			<span>{message}</span>
			<button type="button" onClick={onUndo}>
				{t('shell.undo.action')}
			</button>
			<DismissButton onDismiss={onDismiss} />
		</div>
	);
};
