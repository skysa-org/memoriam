import { type ReactNode, type RefObject, useId } from 'react';

import { useSuspendShortcuts } from '../../commands/context.js';
import { focusOnMount } from '../../framework/focus.js';
import { useModal } from '../../framework/modal.js';
import { t } from '../../i18n/t.js';
import { Icon } from '../Icon.js';
import { InModalHost } from './modalHost.js';

/**
 * A question the app asks over everything, with one answer and Cancel.
 *
 * At the end of the page rather than where it was asked from, so that no
 * stacking context it was asked inside can put it under the notices.
 *
 * Cancel has the focus, as it does everywhere the app asks something, and
 * Escape is Cancel. Tab goes between the buttons and nowhere else: `aria-modal`
 * says the rest of the page is out of reach, so it has to be. The shortcuts
 * are held for as long as it is up, for the same reason — a chord pressed out
 * of habit would act on a page the user cannot get at.
 *
 * `tone` is how the answer is drawn: `primary` for the one the question
 * expects, `danger` for one that deletes.
 */
export interface ConfirmDialogProps {
	title: string;
	children: ReactNode;
	confirmLabel: string;
	tone: 'primary' | 'danger';
	onConfirm: () => void;
	onCancel: () => void;
	/**
	 * Where the focus goes when the dialog does. Without it, back to whatever
	 * had it before, if that is still on the page.
	 */
	returnFocus?: RefObject<HTMLElement | null>;
}

export const ConfirmDialog = ({
	title,
	children,
	confirmLabel,
	tone,
	onConfirm,
	onCancel,
	returnFocus,
}: ConfirmDialogProps) => {
	const titleId = useId();
	const textId = useId();
	useSuspendShortcuts();
	const { dialogRef, backdropProps } = useModal({
		onCancel,
		onPressOutside: onCancel,
		stops: 'button',
		returnFocus,
	});

	return (
		<InModalHost>
			<div className="modal-backdrop" role="presentation" {...backdropProps}>
				<div
					ref={dialogRef}
					className="modal"
					role="alertdialog"
					aria-modal="true"
					aria-labelledby={titleId}
					aria-describedby={textId}
				>
					<div className="modal-head">
						<h2 id={titleId}>{title}</h2>
						<button
							type="button"
							className="icon modal-close"
							aria-label={t('common.close')}
							title={t('common.close')}
							onClick={onCancel}
						>
							<Icon name="close" />
						</button>
					</div>
					<div className="modal-body">
						<p id={textId}>{children}</p>
					</div>
					<div className="modal-actions">
						<button
							ref={focusOnMount}
							type="button"
							className="button"
							onClick={onCancel}
						>
							{t('common.cancel')}
						</button>
						<button
							type="button"
							className={`button ${tone} modal-confirm`}
							onClick={onConfirm}
						>
							{confirmLabel}
						</button>
					</div>
				</div>
			</div>
		</InModalHost>
	);
};
