import { useEffect, useId, useRef, useState } from 'react';

import { Dialog, DialogActions } from './Dialog.js';

/**
 * A name asked for over everything: a collection's, as it is made or renamed.
 *
 * Built on `Dialog` with the field taking the focus and selecting any initial
 * name, since typing is the answer. The answer is offered only once there is a
 * name to give, and is handed back trimmed.
 *
 * `problem` is what was wrong with the last name given, said under the field
 * and kept until the name changes.
 */
export interface NameDialogProps {
	title: string;
	/** What the name is for, under the title. */
	text: string;
	/** What the field is called, as its visible label. */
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
	const fieldId = useId();
	const problemId = useId();
	const field = useRef<HTMLInputElement>(null);
	const [name, setName] = useState(initial);
	const [shown, setShown] = useState(problem);

	useEffect(() => {
		field.current?.select();
	}, []);

	const given = name.trim();

	// A new problem is shown; the old one goes as soon as the name changes.
	const [seen, setSeen] = useState(problem);
	if (seen !== problem) {
		setSeen(problem);
		setShown(problem);
	}

	return (
		<Dialog
			title={title}
			text={text}
			onClose={onCancel}
			onSubmit={() => {
				if (given !== '') onConfirm(given);
			}}
		>
			<div className="field-row">
				<label htmlFor={fieldId}>{label}</label>
				<input
					id={fieldId}
					ref={field}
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
			<DialogActions
				primary={
					<button type="submit" className="button primary" disabled={given === ''}>
						{confirmLabel}
					</button>
				}
			/>
		</Dialog>
	);
};
