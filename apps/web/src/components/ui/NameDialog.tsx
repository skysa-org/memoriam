import { useId, useState } from 'react';

import { useSuspendShortcuts } from '../../commands/context.js';
import { selectOnMount } from '../../framework/focus.js';
import { useModal } from '../../framework/modal.js';
import { t } from '../../i18n/t.js';
import { Icon } from '../Icon.js';
import { InModalHost } from './modalHost.js';

/**
 * A name asked for over everything: a collection's, as it is made or renamed.
 *
 * Drawn and held as `ConfirmDialog` is — at the end of the page, the shortcuts
 * held, Escape as Cancel — with the field taking the focus, since typing is
 * the answer. The answer is offered only once there is a name to give, and is
 * handed back trimmed. Tab stays inside it.
 *
 * `problem` is what was wrong with the last name given, said under the field
 * and kept until the name changes.
 */
export interface NameDialogProps {
	title: string;
	/** What the name is for, under the title. */
	text: string;
	/** What the field is called: its visible label, and its placeholder. */
	label: string;
	confirmLabel: string;
	/** The name to start from: a collection's own, to rename it. */
	initial?: string;
	problem?: string | undefined;
	onConfirm: (name: string) => void;
	onCancel: () => void;
}

export const NameDialog = ({
	title,
	text,
	label,
	confirmLabel,
	initial = '',
	problem,
	onConfirm,
	onCancel,
}: NameDialogProps) => {
	const titleId = useId();
	const textId = useId();
	const fieldId = useId();
	const problemId = useId();
	const [name, setName] = useState(initial);
	const [shown, setShown] = useState(problem);
	useSuspendShortcuts();

	const { dialogRef, backdropProps } = useModal({
		onCancel,
		onPressOutside: onCancel,
		stops: 'input, button:not(:disabled)',
	});

	const given = name.trim();

	const [seen, setSeen] = useState(problem);
	if (seen !== problem) {
		setSeen(problem);
		setShown(problem);
	}

	return (
		<InModalHost>
			<div className="modal-backdrop" role="presentation" {...backdropProps}>
				<form
					ref={dialogRef}
					className="modal"
					role="dialog"
					aria-modal="true"
					aria-labelledby={titleId}
					aria-describedby={textId}
					onSubmit={(event) => {
						event.preventDefault();
						if (given !== '') onConfirm(given);
					}}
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
						<p id={textId}>{text}</p>
						<div className="field-row">
							<label htmlFor={fieldId}>{label}</label>
							<input
								id={fieldId}
								ref={selectOnMount}
								className="field"
								aria-invalid={shown === undefined ? undefined : true}
								aria-describedby={shown === undefined ? undefined : problemId}
								placeholder={label}
								value={name}
								onChange={(event) => {
									setName(event.target.value);
									setShown(undefined);
								}}
							/>
							{shown !== undefined && (
								<p id={problemId} className="field-problem" role="alert">
									{shown}
								</p>
							)}
						</div>
					</div>
					<div className="modal-actions">
						<button type="button" className="button" onClick={onCancel}>
							{t('common.cancel')}
						</button>
						<button
							type="submit"
							className="button primary modal-confirm"
							disabled={given === ''}
						>
							{confirmLabel}
						</button>
					</div>
				</form>
			</div>
		</InModalHost>
	);
};
