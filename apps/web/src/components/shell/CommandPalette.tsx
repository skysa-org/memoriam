import { useMemo, useState } from 'react';

import { chordLabel } from '../../commands/chord.js';
import { useCommands, useSuspendShortcuts } from '../../commands/context.js';
import type { Command } from '../../commands/registry.js';
import { focusOnMount, scrollIntoViewOnMount } from '../../framework/focus.js';
import { useModal } from '../../framework/modal.js';
import { t } from '../../i18n/t.js';

// docs/ARCHITECTURE.md#palette-behaviour
export interface CommandPaletteProps {
	onClose: () => void;
}

const matching = (commands: readonly Command[], query: string): readonly Command[] => {
	const words = query
		.toLowerCase()
		.split(/\s+/)
		.filter((word) => word !== '');
	const found =
		words.length === 0
			? commands
			: commands.filter((command) => {
					const haystack = `${command.label} ${command.group}`.toLowerCase();
					return words.every((word) => haystack.includes(word));
				});
	return [...found].sort(
		(one, two) => one.group.localeCompare(two.group) || one.label.localeCompare(two.label)
	);
};

const firstUsable = (commands: readonly Command[]): number => {
	const at = commands.findIndex((command) => command.enabled);
	return at === -1 ? 0 : at;
};

/**
 * Mounted only while it is open, which is what empties the field: a palette
 * that remembers last time's query shows a filtered list to somebody who has
 * just asked to see everything.
 */
export const CommandPalette = ({ onClose }: CommandPaletteProps) => {
	const commands = useCommands();
	const [query, setQuery] = useState('');
	const [at, setAt] = useState<number | null>(null);
	useSuspendShortcuts();

	const { backdropProps } = useModal({ onlyIfLost: true, onPressOutside: onClose });

	const shown = useMemo(() => matching(commands, query), [commands, query]);
	const cursor = shown.length === 0 ? 0 : Math.min(at ?? firstUsable(shown), shown.length - 1);
	const active = shown[cursor];

	const choose = (command: Command) => {
		if (!command.enabled) return;
		onClose();
		command.run();
	};

	return (
		<div
			className="palette-backdrop"
			role="presentation"
			{...backdropProps}
			onMouseDown={(event) => {
				if (event.target === event.currentTarget) event.preventDefault();
			}}
		>
			<div
				className="palette"
				role="dialog"
				aria-modal="true"
				aria-label={t('shell.palette.list')}
			>
				<input
					ref={focusOnMount}
					type="text"
					onKeyDown={(event) => {
						if (event.key === 'Escape') {
							event.preventDefault();
							onClose();
							return;
						}
						if (event.key === 'Tab') {
							event.preventDefault();
							return;
						}
						if (event.key === 'ArrowDown') {
							event.preventDefault();
							setAt(shown.length === 0 ? 0 : (cursor + 1) % shown.length);
							return;
						}
						if (event.key === 'ArrowUp') {
							event.preventDefault();
							setAt(
								shown.length === 0 ? 0 : (cursor - 1 + shown.length) % shown.length
							);
							return;
						}
						if (event.key === 'Enter') {
							event.preventDefault();
							if (active !== undefined) choose(active);
						}
					}}
					className="palette-field"
					aria-label={t('shell.palette.search')}
					placeholder={t('shell.palette.placeholder')}
					value={query}
					onChange={(event) => {
						setQuery(event.target.value);
						setAt(null);
					}}
					role="combobox"
					aria-expanded={shown.length > 0}
					aria-controls={shown.length > 0 ? 'palette-list' : undefined}
					aria-activedescendant={
						active === undefined ? undefined : `palette-${active.id}`
					}
				/>

				{shown.length === 0 ? (
					<p className="muted placeholder" role="status">
						{t('shell.palette.noMatch', { query })}
					</p>
				) : (
					<ul id="palette-list" role="listbox" aria-label={t('shell.palette.list')}>
						{shown.map((command, index) => (
							<li
								key={command.id}
								id={`palette-${command.id}`}
								ref={index === cursor ? scrollIntoViewOnMount : undefined}
								role="option"
								aria-selected={index === cursor}
								aria-disabled={command.enabled ? undefined : true}
								className={index === cursor ? 'palette-row active' : 'palette-row'}
								onMouseDown={(event) => {
									event.preventDefault();
									choose(command);
								}}
							>
								<span className="palette-label">{command.label}</span>
								<span className="palette-group">{command.group}</span>
								{command.chord !== undefined && (
									<kbd className="palette-chord">{chordLabel(command.chord)}</kbd>
								)}
							</li>
						))}
					</ul>
				)}
			</div>
		</div>
	);
};
