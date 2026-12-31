import { useRef } from 'react';

import { t } from '../../i18n/t.js';
import { Icon } from '../Icon.js';
import { usePressAway } from './usePressAway.js';

/**
 * What a toast is about. It decides the colour, the weight of the words, and
 * how the message announces. Ported from skysa-notes' `Toast`.
 */
type ToastTone = 'success' | 'warning' | 'error';

/**
 * An error and a warning interrupt a screen reader; a success waits its turn.
 */
const ROLE: Record<ToastTone, 'alert' | 'status'> = {
	success: 'status',
	warning: 'alert',
	error: 'alert',
};

export interface ToastProps {
	/** What happened, in the user's words. */
	message: string;
	tone: ToastTone;
	/** Stable across renders, as it is wired to the press-away listener. */
	onDismiss: () => void;
}

/**
 * News of something that has just happened, floated over the shell. Goes when
 * dismissed or when the user presses anywhere else on the page (not inside a
 * modal dialog over it).
 */
export const Toast = ({ message, tone, onDismiss }: ToastProps) => {
	const card = useRef<HTMLDivElement>(null);

	usePressAway(
		[card],
		() => {
			onDismiss();
		},
		{ ignoreModals: true }
	);

	return (
		<div ref={card} className="toast" data-toast-tone={tone} role={ROLE[tone]}>
			<span>{message}</span>
			<DismissButton onDismiss={onDismiss} />
		</div>
	);
};

/**
 * A notice's way out: a quiet × in its corner (`.toast-close`). A text Dismiss
 * button of the same weight beside Undo competed with the one thing the notice
 * offers to do.
 */
export const DismissButton = ({ onDismiss }: { onDismiss: () => void }) => (
	<button
		type="button"
		className="icon icon-quiet toast-close"
		aria-label={t('common.dismiss')}
		onClick={onDismiss}
	>
		<Icon name="close" />
	</button>
);
