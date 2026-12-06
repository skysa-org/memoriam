import { cleanPaste } from '@memoriam/core';
import { ROOT } from '@skysa/storage';
import { useBlocker } from '@tanstack/react-router';
import { type ClipboardEvent, type SyntheticEvent, useId, useRef, useState } from 'react';

import { t } from '../i18n/t.js';
import type { PassageDetails } from '../store/passages.js';
import { CleanPreview } from './CleanPreview.js';
import { ConfirmDialog } from './ui/ConfirmDialog.js';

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
type Offer =
	| Readonly<{ kind: 'paste'; before: string; after: string; start: number; end: number }>
	| Readonly<{ kind: 'field'; before: string; after: string }>;

const normalizeLineEndings = (text: string): string => text.replace(/\r\n?/g, '\n');

const insert = (text: string, start: number, end: number, next: string): string => {
	// Textarea selection offsets count each line break as one character.
	const fieldText = normalizeLineEndings(text);
	return `${fieldText.slice(0, start)}${next}${fieldText.slice(end)}`;
};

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

const same = (a: PassageDetails, b: PassageDetails): boolean =>
	a.title === b.title &&
	a.reference === b.reference &&
	a.collection === b.collection &&
	a.text === b.text;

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
	const [offer, setOffer] = useState<Offer | undefined>(undefined);
	const textField = useRef<HTMLTextAreaElement>(null);
	// Read by the blocker at the moment it is asked, which is after a save has
	// begun to navigate: state would still say there were changes.
	const leaving = useRef(false);
	const ids = { title: useId(), reference: useId(), collection: useId(), text: useId() };
	const hints = { title: useId(), reference: useId(), text: useId() };

	const cleanedBody = cleanPaste(details.text);
	const canClean = cleanedBody !== details.text;

	const changed = !same(details, start);
	const blocker = useBlocker({
		shouldBlockFn: () => changed && !leaving.current,
		enableBeforeUnload: () => changed && !leaving.current,
		withResolver: true,
	});

	const set =
		(field: keyof PassageDetails) =>
		(event: { target: { value: string } }): void => {
			setDetails((now) => ({ ...now, [field]: event.target.value }));
		};

	// Held, rather than written, when cleaning would change it. A paste that
	// needs nothing goes in as the browser would have put it.
	const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>): void => {
		const pasted = normalizeLineEndings(
			event.clipboardData.getData('text/plain') || event.clipboardData.getData('text')
		);
		if (pasted === '') return;
		const cleaned = cleanPaste(pasted);
		if (cleaned === pasted) return;
		event.preventDefault();
		const field = event.currentTarget;
		setOffer({
			kind: 'paste',
			before: pasted,
			after: cleaned,
			start: field.selectionStart,
			end: field.selectionEnd,
		});
	};

	const acceptClean = (): void => {
		if (offer === undefined) return;
		const next =
			offer.kind === 'paste'
				? insert(details.text, offer.start, offer.end, offer.after)
				: offer.after;
		setDetails((now) => ({ ...now, text: next }));
		setOffer(undefined);
	};

	const keepOriginal = (): void => {
		if (offer === undefined || offer.kind === 'field') {
			setOffer(undefined);
			return;
		}
		setDetails((now) => ({
			...now,
			text: insert(now.text, offer.start, offer.end, offer.before),
		}));
		setOffer(undefined);
	};

	const submit = (event: SyntheticEvent) => {
		event.preventDefault();
		if (details.text.trim() === '' || saving) return;
		setSaving(true);
		leaving.current = true;
		onSave(details)
			.catch(() => undefined)
			.finally(() => {
				leaving.current = false;
				setSaving(false);
			});
	};

	// Known collections, and the one being edited into if it is somehow not
	// among them, so the choice shown is always the one that will be saved.
	const known =
		details.collection === ROOT || collections.some((each) => each.path === details.collection);
	const choices = known
		? collections
		: [...collections, { path: details.collection, name: details.collection }];

	return (
		<form className="editor" onSubmit={submit}>
			<header className="screen-header">
				<h1>{heading}</h1>
			</header>

			<div className="field-row">
				<label htmlFor={ids.title}>{t('passage.editor.title')}</label>
				<input
					id={ids.title}
					className="field"
					value={details.title}
					onChange={set('title')}
					aria-describedby={hints.title}
					autoComplete="off"
				/>
				<p id={hints.title} className="field-hint">
					{t('passage.editor.titleHint')}
				</p>
			</div>

			<div className="field-row">
				<label htmlFor={ids.reference}>{t('passage.editor.reference')}</label>
				<input
					id={ids.reference}
					className="field"
					value={details.reference}
					onChange={set('reference')}
					aria-describedby={hints.reference}
					autoComplete="off"
				/>
				<p id={hints.reference} className="field-hint">
					{t('passage.editor.referenceHint')}
				</p>
			</div>

			<div className="field-row">
				<label htmlFor={ids.collection}>{t('passage.editor.collection')}</label>
				<select
					id={ids.collection}
					className="field"
					value={details.collection}
					onChange={set('collection')}
				>
					<option value={ROOT}>{t('passage.editor.noCollection')}</option>
					{choices.map((each) => (
						<option key={each.path} value={each.path}>
							{each.name}
						</option>
					))}
				</select>
			</div>

			<div className="field-row">
				<label htmlFor={ids.text}>{t('passage.editor.text')}</label>
				<textarea
					ref={textField}
					id={ids.text}
					className="field passage-field"
					value={details.text}
					onChange={set('text')}
					onPaste={onPaste}
					aria-describedby={hints.text}
					rows={14}
					required
				/>
				<p id={hints.text} className="field-hint">
					{t('passage.editor.textHint')}
				</p>
				{canClean && (
					<div className="form-actions">
						<button
							type="button"
							className="button ghost"
							onClick={() => {
								setOffer({
									kind: 'field',
									before: details.text,
									after: cleanedBody,
								});
							}}
						>
							{t('passage.editor.clean.open')}
						</button>
					</div>
				)}
			</div>

			{problem !== undefined && (
				<p className="form-problem" role="alert">
					{problem}
				</p>
			)}

			<div className="form-actions">
				<button
					type="submit"
					className="button primary"
					disabled={details.text.trim() === '' || saving}
				>
					{saveLabel}
				</button>
				<button type="button" className="button" onClick={onCancel}>
					{t('common.cancel')}
				</button>
			</div>

			{offer !== undefined && (
				<CleanPreview
					before={offer.before}
					after={offer.after}
					editorField={textField}
					onAccept={acceptClean}
					onKeep={keepOriginal}
				/>
			)}

			{blocker.status === 'blocked' && (
				<ConfirmDialog
					title={t('passage.editor.discard.title')}
					confirmLabel={t('passage.editor.discard.confirm')}
					tone="danger"
					onConfirm={blocker.proceed}
					onCancel={blocker.reset}
				>
					{t('passage.editor.discard.text')}
				</ConfirmDialog>
			)}
		</form>
	);
};
