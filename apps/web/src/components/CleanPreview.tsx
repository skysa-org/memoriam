import { type RefObject, useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

import { useSuspendShortcuts } from '../commands/context.js';
import { t } from '../i18n/t.js';
import { useFocusBack } from './ui/useFocusBack.js';

/**
 * The text before and after cleaning, and the choice to use either
 * (docs/ARCHITECTURE.md §2, "A paste"). Nothing is written until the user
 * says so. Escape keeps the original, and the focus starts on the cleaned
 * text so that version is announced.
 */
export interface CleanPreviewProps {
	before: string;
	after: string;
	editorField: RefObject<HTMLTextAreaElement | null>;
	onAccept: () => void;
	onKeep: () => void;
}

export const CleanPreview = ({
	before,
	after,
	editorField,
	onAccept,
	onKeep,
}: CleanPreviewProps) => {
	const titleId = useId();
	const textId = useId();
	const beforeId = useId();
	const afterId = useId();
	const dialog = useRef<HTMLDivElement>(null);
	const cleaned = useRef<HTMLTextAreaElement>(null);
	useSuspendShortcuts();
	useFocusBack(undefined, { onlyIfLost: true });

	useEffect(() => {
		cleaned.current?.focus();
	}, []);

	useEffect(() => {
		const element = dialog.current;
		if (element === null) return undefined;
		const onKey = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				event.preventDefault();
				onKeep();
				return;
			}
			if (event.key !== 'Tab') return;
			const stops = [
				...element.querySelectorAll<HTMLElement>('textarea, button:not(:disabled)'),
			];
			const at = stops.indexOf(document.activeElement as HTMLElement);
			const next = (at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length;
			event.preventDefault();
			stops[next]?.focus();
		};
		element.addEventListener('keydown', onKey);
		return () => {
			element.removeEventListener('keydown', onKey);
		};
	}, [onKeep]);

	return createPortal(
		<div className="modal-backdrop">
			<div
				ref={dialog}
				className="modal"
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				aria-describedby={textId}
			>
				<h2 id={titleId}>{t('passage.editor.clean.title')}</h2>
				<p id={textId}>{t('passage.editor.clean.text')}</p>
				<div className="field-row">
					<label htmlFor={beforeId}>{t('passage.editor.clean.before')}</label>
					<textarea
						id={beforeId}
						className="field passage-field"
						readOnly
						rows={3}
						value={before}
					/>
				</div>
				<div className="field-row">
					<label htmlFor={afterId}>{t('passage.editor.clean.after')}</label>
					<textarea
						ref={cleaned}
						id={afterId}
						className="field passage-field"
						readOnly
						rows={3}
						value={after}
					/>
				</div>
				<div className="modal-actions">
					<button
						type="button"
						className="button primary"
						onClick={() => {
							onAccept();
							editorField.current?.focus();
						}}
					>
						{t('passage.editor.clean.accept')}
					</button>
					<button type="button" className="button" onClick={onKeep}>
						{t('passage.editor.clean.keep')}
					</button>
				</div>
			</div>
		</div>,
		document.body
	);
};
