import { useId } from 'react';

import { useSuspendShortcuts } from '../commands/context.js';
import { t } from '../i18n/t.js';

/**
 * The text before and after cleaning, and the choice to use either
 * (docs/ARCHITECTURE.md §2, "A paste"). Nothing is written until the user
 * says so. Escape keeps the original, and the focus starts on the cleaned
 * text so that version is announced.
 */
export interface CleanPreviewProps {
	offer: Readonly<{ before: string; after: string }> | undefined;
	onChoose: (accept: boolean) => void;
}

// The element can exist in environments that lack the native modal methods.
type Dialog = Omit<HTMLDialogElement, 'showModal' | 'close'> &
	Partial<Pick<HTMLDialogElement, 'showModal' | 'close'>>;

const showPreview = (dialog: Dialog | null): void => {
	if (dialog === null || dialog.open) return;
	if (dialog.showModal) dialog.showModal();
	else dialog.open = true;
	// The second control is Cleaned in the comparison and Cancel in the discard prompt.
	dialog.querySelectorAll<HTMLElement>('textarea,button')[1]?.focus();
};

export const CleanPreview = ({ offer, onChoose }: CleanPreviewProps) => {
	const textId = useId();
	useSuspendShortcuts();
	const discard = offer === undefined;
	const message = `passage.editor.${discard ? 'discard' : 'clean'}` as const;
	const title = t(`${message}.title`);
	const choose = (dialog: Dialog, accept: boolean) => {
		dialog.close?.();
		onChoose(accept);
	};

	return (
		<dialog
			ref={showPreview}
			className="modal"
			role={discard ? 'alertdialog' : undefined}
			aria-label={title}
			aria-describedby={discard ? undefined : textId}
			onCancel={(event) => {
				event.preventDefault();
				choose(event.currentTarget, false);
			}}
			onSubmit={(event) => {
				event.preventDefault();
				const button = event.nativeEvent.submitter as HTMLButtonElement | null;
				choose(event.currentTarget, Boolean(button?.value));
			}}
		>
			<h2>{title}</h2>
			{!discard && <p id={textId}>{t('passage.editor.clean.text')}</p>}
			{offer !== undefined &&
				(['before', 'after'] as const).map((version) => (
					<label className="field-row" key={version}>
						{t(`passage.editor.clean.${version}`)}
						<textarea
							className="field passage-field"
							readOnly
							rows={3}
							value={offer[version]}
						/>
					</label>
				))}
			<form method="dialog" className="modal-actions">
				<button value="yes" className={discard ? 'button danger' : 'button primary'}>
					{t(`${message}.confirm`)}
				</button>
				<button className="button">{t(`${message}.cancel`)}</button>
			</form>
		</dialog>
	);
};
