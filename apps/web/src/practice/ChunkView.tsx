import type { Shown, Typing } from '@memoriam/core';

import type { ShownLine } from '../components/shownPassage.js';
import { t } from '../i18n/t.js';

type State = 'typed' | 'missed' | 'wrong' | 'hint' | 'outline' | Shown;

const stateOf = (typing: Typing, shown: Shown, at: number): State => {
	const result = typing.results[at];
	if (result !== undefined) return result.missed ? 'missed' : 'typed';
	if (at !== typing.results.length) return shown;
	if (typing.wrong !== undefined) return 'wrong';
	if (typing.hint === 'word') return 'hint';
	return typing.hint === 'outline' ? 'outline' : shown;
};

/**
 * A miss and a full hint reveal the word. An outline leaves its name hidden.
 */
export const announcementOf = ({ effect, wrong, hint }: Typing, word?: string): string => {
	if (word === undefined) return '';
	if (effect === 'wrong' && wrong === 'miss') return t('practice.missed', { word });
	if (effect !== 'hint') return '';
	return hint === 'outline' ? t('practice.hintOutline') : t('practice.hintWord', { word });
};

export const ChunkView = ({
	lines,
	start,
	shown,
	typing,
	label,
	onTap,
}: Readonly<{
	lines: readonly ShownLine[];
	start: number;
	shown: readonly Shown[];
	typing: Typing;
	label: string;
	onTap: () => void;
}>) => (
	<div
		className="chunk-view"
		role="group"
		aria-label={label}
		onPointerDown={(event) => {
			event.preventDefault();
			onTap();
		}}
	>
		{lines.map((line) => {
			const first = line.words[0];
			if (
				first === undefined ||
				(first.index - start > typing.results.length &&
					shown[first.index - start] === 'bare')
			) {
				return null;
			}
			return (
				<span key={first.index} className="chunk-line">
					{line.lead}
					{line.words.map((word) => {
						const at = word.index - start;
						const state = stateOf(typing, shown[at] ?? 'word', at);
						const current = at === typing.results.length;
						if (state === 'bare') {
							return current ? (
								<span key={word.index} className="chunk-caret" aria-hidden="true" />
							) : null;
						}
						return (
							<span key={word.index}>
								<span
									className={`chunk-word ${state}${current ? ' current' : ''}`}
									aria-hidden={state === 'placeholder' || undefined}
								>
									{word.text}
								</span>
								{word.after}
							</span>
						);
					})}
				</span>
			);
		})}
	</div>
);
