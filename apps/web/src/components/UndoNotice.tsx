import { useTimeout } from '../framework/time.js';
import { t } from '../i18n/t.js';
import { useHold } from './hold.js';

/**
 * How long a delete can be taken back from here. Long enough to notice what has
 * gone and reach for the button.
 */
export const UNDO_WINDOW_MS = 10_000;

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
 * and the clock stops while it holds the pointer or the focus (`useHold`).
 */
export const UndoNotice = ({ message, onUndo, onDismiss }: UndoNoticeProps) => {
	const { held, holdProps } = useHold();
	useTimeout(held ? undefined : UNDO_WINDOW_MS, onDismiss);

	return (
		<div className="toast" role="status" {...holdProps}>
			<span>{message}</span>
			<button type="button" onClick={onUndo}>
				{t('shell.undo.action')}
			</button>
			<button type="button" className="ghost" onClick={onDismiss}>
				{t('common.dismiss')}
			</button>
		</div>
	);
};
