import { cleanPaste, toLf } from '@memoriam/core';
import { cell, ROOT } from '@skysa/storage';
import { useRouter } from '@tanstack/react-router';
import {
	type ChangeEvent,
	type ClipboardEvent,
	type SyntheticEvent,
	useEffect,
	useId,
	useRef,
	useState,
} from 'react';

import { t } from '../i18n/t.js';
import type { PassageDetails } from '../store/passages.js';
import { CleanPreview } from './CleanPreview.js';

/**
 * A passage's words and details, as they are added or edited: a title, where
 * the words are from, the collection, and the words themselves in a plain text
 * area, line breaks and all (docs/ARCHITECTURE.md §2).
 *
 * Saved when the user says so, not as they type: a passage is practised from
 * what was saved, and half an edit is not a passage anyone means to learn.
 * Leaving with changes unsaved asks first — by Cancel, by the bar of screens,
 * or by closing the tab. A paste that carries verse numbers or other furniture
 * of a page is offered back cleaned, and stays as pasted until that is accepted.
 */

/** A cleaning the user has been shown and has not answered yet. */
interface Offer {
	before: string;
	after: string;
	selection?: readonly [prefix: string, suffix: string];
}

const FIELD_NAMES = ['title', 'reference', 'collection', 'text'] as const;

export interface PassageEditorProps {
	heading: string;
	initial: PassageDetails;
	/** The collections there are, by path. */
	collections: readonly Readonly<{ path: string; name: string }>[];
	saveLabel: string;
	/** What went wrong with the last save, said above the buttons. */
	problem?: string | undefined;
	onSave: (details: PassageDetails) => Promise<void>;
	onCancel: () => void;
}

export const PassageEditor = ({
	heading,
	initial,
	collections,
	saveLabel,
	problem,
	onSave,
	onCancel,
}: PassageEditorProps) => {
	// What editing began from, kept: the passage may be saved in another tab
	// meanwhile, and that is not a change made here.
	const [start] = useState(initial);
	const [details, setDetails] = useState(initial);
	const [saving, setSaving] = useState(false);
	// A paste, or the whole field, waiting on the preview. Nothing is written
	// into the field until the user picks one of the two versions.
	const [offer, setOffer] = useState<Offer | ((block: boolean) => void)>();
	// Read by the blocker at the moment it is asked, which is after a save has
	// begun to navigate: state would still say there were changes.
	const leaving = useRef(false);
	const id = useId();

	const cleanedBody = cleanPaste(details.text);
	const canClean = cleanedBody !== details.text;
	const canSave = !saving && details.text.trim() !== '';

	const changed = FIELD_NAMES.some((field) => details[field] !== start[field]);
	const { history } = useRouter();
	useEffect(() => {
		if (!changed) return undefined;
		const pending = cell<((block: boolean) => void) | undefined>(undefined);
		const unblock = history.block({
			enableBeforeUnload: () => !leaving.current,
			blockerFn: () => {
				if (leaving.current) return false;
				pending.current?.(true);
				return new Promise<boolean>((resolve) => {
					pending.current = resolve;
					setOffer(() => resolve);
				});
			},
		});
		return () => {
			unblock();
			pending.current?.(true);
		};
	}, [changed, history]);

	const onChange = (
		event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
	) => {
		const { name, value } = event.currentTarget;
		setDetails((now) => ({ ...now, [name]: value }));
	};

	// Held, rather than written, when cleaning would change it. A paste that
	// needs nothing goes in as the browser would have put it.
	const onPaste = (event: ClipboardEvent<HTMLFormElement>): void => {
		const field = event.target;
		if (!(field instanceof HTMLTextAreaElement)) return;
		const pasted = toLf(event.clipboardData.getData('text/plain'));
		const cleaned = cleanPaste(pasted);
		if (cleaned === pasted) return;
		event.preventDefault();
		// The browser value and selection offsets use the same line endings.
		const { value, selectionStart, selectionEnd } = field;
		setOffer({
			before: pasted,
			after: cleaned,
			selection: [value.slice(0, selectionStart), value.slice(selectionEnd)],
		});
	};

	const choose = (accept: boolean): void => {
		setOffer(undefined);
		if (typeof offer === 'function') {
			offer(!accept);
			return;
		}
		if (!offer || (!offer.selection && !accept)) return;
		const text = accept ? offer.after : offer.before;
		setDetails((now) => ({ ...now, text: offer.selection?.join(text) ?? text }));
		document.getElementById(`${id}-text`)?.focus();
	};

	const submit = (event: SyntheticEvent) => {
		event.preventDefault();
		if (!canSave) return;
		setSaving(true);
		leaving.current = true;
		const finish = () => {
			leaving.current = false;
			setSaving(false);
		};
		void onSave(details).then(finish, finish);
	};

	// Known collections, and the one being edited into if it is somehow not
	// among them, so the choice shown is always the one that will be saved.
	const options = [{ path: ROOT, name: t('passage.editor.noCollection') }, ...collections];
	const choices = options.some(({ path }) => path === details.collection)
		? options
		: [...options, { path: details.collection, name: details.collection }];

	return (
		<>
			<form className="editor" onSubmit={submit} onPaste={onPaste}>
				<header className="screen-header">
					<h1>{heading}</h1>
				</header>

				{FIELD_NAMES.map((field) => {
					const Control =
						field === 'text' ? 'textarea' : field === 'collection' ? 'select' : 'input';
					const fieldId = `${id}-${field}`;
					const hintId = field === 'collection' ? undefined : `${fieldId}-hint`;
					return (
						<div className="field-row" key={field}>
							<label htmlFor={fieldId}>{t(`passage.editor.${field}`)}</label>
							<Control
								id={fieldId}
								name={field}
								className={field === 'text' ? 'field passage-field' : 'field'}
								value={details[field]}
								onChange={onChange}
								aria-describedby={hintId}
								rows={field === 'text' ? 14 : undefined}
								required={field === 'text'}
								autoComplete={Control === 'input' ? 'off' : undefined}
							>
								{field === 'collection'
									? choices.map(({ path, name }) => (
											<option key={path} value={path}>
												{name}
											</option>
										))
									: undefined}
							</Control>
							{field !== 'collection' && (
								<p id={hintId} className="field-hint">
									{t(`passage.editor.${field}Hint`)}
								</p>
							)}
							{field === 'text' && canClean && (
								<div className="form-actions">
									<button
										type="button"
										className="button ghost"
										onClick={() =>
											setOffer({ before: details.text, after: cleanedBody })
										}
									>
										{t('passage.editor.clean.open')}
									</button>
								</div>
							)}
						</div>
					);
				})}

				{problem && (
					<p className="form-problem" role="alert">
						{problem}
					</p>
				)}

				<div className="form-actions">
					<button type="submit" className="button primary" disabled={!canSave}>
						{saveLabel}
					</button>
					<button type="button" className="button" onClick={onCancel}>
						{t('common.cancel')}
					</button>
				</div>
			</form>

			{offer && (
				<CleanPreview
					key={typeof offer}
					offer={typeof offer === 'function' ? undefined : offer}
					onChoose={choose}
				/>
			)}
		</>
	);
};
