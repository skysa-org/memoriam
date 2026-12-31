import { useId } from 'react';

import { useSuspendShortcuts } from '../commands/context.js';
import { focusOnMount } from '../framework/focus.js';
import { useModal } from '../framework/modal.js';
import { t } from '../i18n/t.js';
import { Icon } from './Icon.js';
import { InModalHost } from './ui/modalHost.js';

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

export const CleanPreview = ({ offer, onChoose }: CleanPreviewProps) => {
	const titleId = useId();
	const textId = useId();
	useSuspendShortcuts();
	const discard = offer === undefined;
	const message = `passage.editor.${discard ? 'discard' : 'clean'}` as const;
	const title = t(`${message}.title`);
	const onCancel = () => {
		onChoose(false);
	};
	const { dialogRef, backdropProps } = useModal({
		onCancel,
		onPressOutside: onCancel,
		stops: 'textarea, button:not(:disabled)',
		onlyIfLost: true,
	});

	return (
		<InModalHost>
			<div className="modal-backdrop" role="presentation" {...backdropProps}>
				<div
					ref={dialogRef}
					className="modal"
					role={discard ? 'alertdialog' : 'dialog'}
					aria-modal="true"
					aria-labelledby={titleId}
					aria-describedby={discard ? undefined : textId}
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
						{!discard && <p id={textId}>{t('passage.editor.clean.text')}</p>}
						{offer !== undefined &&
							(['before', 'after'] as const).map((version) => (
								<label className="field-row" key={version}>
									{t(`passage.editor.clean.${version}`)}
									<textarea
										ref={version === 'after' ? focusOnMount : undefined}
										className="field passage-field"
										readOnly
										rows={3}
										value={offer[version]}
									/>
								</label>
							))}
					</div>
					<div className="modal-actions">
						<button
							ref={discard ? focusOnMount : undefined}
							type="button"
							className="button"
							onClick={onCancel}
						>
							{t(`${message}.cancel`)}
						</button>
						<button
							type="button"
							className={
								discard
									? 'button danger modal-confirm'
									: 'button primary modal-confirm'
							}
							onClick={() => {
								onChoose(true);
							}}
						>
							{t(`${message}.confirm`)}
						</button>
					</div>
				</div>
			</div>
		</InModalHost>
	);
};
