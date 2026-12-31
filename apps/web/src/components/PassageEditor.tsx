import { chunkPassage, cleanPaste, CURRENT_CHUNKER, toLf } from '@memoriam/core';
import { ROOT } from '@skysa/storage';
import { useBlocker } from '@tanstack/react-router';
import {
	type ChangeEvent,
	type ClipboardEvent,
	type SyntheticEvent,
	useId,
	useMemo,
	useRef,
	useState,
} from 'react';

import { parseChord } from '../commands/chord.js';
import { useCommand } from '../commands/context.js';
import { t } from '../i18n/t.js';
import type { PassageDetails } from '../store/passages.js';
import { CleanPreview } from './CleanPreview.js';

// docs/ARCHITECTURE.md#passage-editor
interface Offer {
	before: string;
	after: string;
	selection?: readonly [prefix: string, suffix: string];
}

const FIELD_NAMES = ['title', 'reference', 'collection', 'text'] as const;
const SAVE_CHORD = parseChord('Mod+S');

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
	const [start] = useState(initial);
	const [details, setDetails] = useState(initial);
	const [saving, setSaving] = useState(false);
	const [offer, setOffer] = useState<Offer>();
	const leaving = useRef(false);
	const id = useId();

	const cleanedBody = cleanPaste(details.text);
	const canClean = cleanedBody !== details.text;
	const canSave = !saving && details.text.trim() !== '';
	const chunked = useMemo(
		() =>
			details.text.trim() === '' ? undefined : chunkPassage(details.text, CURRENT_CHUNKER),
		[details.text]
	);

	const changed = FIELD_NAMES.some((field) => details[field] !== start[field]);
	const blocker = useBlocker({
		shouldBlockFn: () => {
			if (leaving.current) return false;
			if (blocker.status === 'blocked') blocker.reset();
			return true;
		},
		enableBeforeUnload: () => !leaving.current,
		disabled: !changed,
		withResolver: true,
	});

	const onChange = (
		event: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
	) => {
		const { name, value } = event.currentTarget;
		setDetails((now) => ({ ...now, [name]: value }));
	};

	const onPaste = (event: ClipboardEvent<HTMLFormElement>): void => {
		const field = event.target;
		if (!(field instanceof HTMLTextAreaElement)) return;
		const pasted = toLf(event.clipboardData.getData('text/plain'));
		const cleaned = cleanPaste(pasted);
		if (cleaned === pasted) return;
		event.preventDefault();
		const { value, selectionStart, selectionEnd } = field;
		setOffer({
			before: pasted,
			after: cleaned,
			selection: [value.slice(0, selectionStart), value.slice(selectionEnd)],
		});
	};

	const choose = (accept: boolean): void => {
		setOffer(undefined);
		if (blocker.status === 'blocked') {
			if (accept) blocker.proceed();
			else blocker.reset();
			return;
		}
		if (!offer || (!offer.selection && !accept)) return;
		const text = accept ? offer.after : offer.before;
		setDetails((now) => ({ ...now, text: offer.selection?.join(text) ?? text }));
		document.getElementById(`${id}-text`)?.focus();
	};

	const save = () => {
		if (!canSave) return;
		setSaving(true);
		leaving.current = true;
		const finish = () => {
			leaving.current = false;
			setSaving(false);
		};
		void onSave(details).then(finish, finish);
	};

	useCommand({
		id: 'passage.save',
		label: saveLabel,
		group: t('shell.commands.group.passage'),
		chord: SAVE_CHORD,
		enabled: canSave,
		run: save,
	});

	const submit = (event: SyntheticEvent) => {
		event.preventDefault();
		save();
	};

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
							{field === 'text' && chunked !== undefined && (
								<p className="field-hint">
									{t('passage.words', { count: chunked.words.length })}
									{' · '}
									{t('passage.parts', { count: chunked.chunks.length })}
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

			{blocker.status === 'blocked' ? (
				<CleanPreview key="discard" offer={undefined} onChoose={choose} />
			) : (
				offer && <CleanPreview key="clean" offer={offer} onChoose={choose} />
			)}
		</>
	);
};
