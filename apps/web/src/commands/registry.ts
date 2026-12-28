import { createEmitter } from '@skysa/client';
import { cell } from '@skysa/storage';

import type { Registrar } from '../framework/registered.js';
import type { Chord } from './chord.js';

/**
 * Something the app can be asked to do, declared by whoever owns the action, so
 * the keyboard and the palette read one list (docs/ARCHITECTURE.md#command-registry).
 */
export interface Command {
	/** Stable, and unique across the app: it is the registration key. */
	readonly id: string;
	/** What the palette shows. Sentence case, no trailing period. */
	readonly label: string;
	/** Where it belongs in the palette, and a word to search it by. */
	readonly group: string;
	readonly chord?: Chord;
	/**
	 * False when the command exists but cannot be run now — no passage open,
	 * nothing due. It stays *visible* and is shown as unavailable rather than
	 * quietly vanishing: a palette whose contents change as the user moves around
	 * cannot be learned, and "why is it not there" is a worse question than "why
	 * is it grayed out".
	 */
	readonly enabled: boolean;
	readonly run: () => void;
}

export interface CommandRegistry {
	/** Add a command, and hand back the way to take it out again. */
	readonly register: (command: Command) => () => void;
	readonly list: () => readonly Command[];
	readonly subscribe: (listener: () => void) => () => void;
	/**
	 * Hold every chord until the returned release is called.
	 *
	 * For whoever is in front of the user: a modal dialog is the app saying "this
	 * first", and a shortcut that fires behind it acts on a screen the user
	 * cannot see, and the palette would then run whatever row Enter was resting
	 * on, on top of that.
	 *
	 * Counted rather than a flag, so two overlapping holders cannot release each
	 * other's.
	 */
	readonly suspend: () => () => void;
	/** `suspend` as a `Registrar`, made once with the registry, for a hold kept while a component is drawn. */
	readonly suspension: Registrar<undefined>;
	readonly suspended: () => boolean;
}

export const createCommandRegistry = (): CommandRegistry => {
	const commands = new Map<string, Command>();
	const changes = createEmitter();
	const holds = new Set<object>();
	const snapshot = cell<readonly Command[]>([]);

	const changed = () => {
		snapshot.current = [...commands.values()];
		changes.emit();
	};

	const suspend = (): (() => void) => {
		const hold = {};
		holds.add(hold);
		return () => {
			holds.delete(hold);
		};
	};

	return {
		register: (command) => {
			commands.set(command.id, command);
			changed();
			return () => {
				if (commands.get(command.id) === command) {
					commands.delete(command.id);
					changed();
				}
			};
		},
		list: () => snapshot.current,
		subscribe: changes.subscribe,
		suspend,
		suspension: { register: suspend },
		suspended: () => holds.size > 0,
	};
};

/**
 * Whether a keystroke should be allowed to reach a chord, given where it
 * landed.
 *
 * `Mod+K` always may: it is not something anybody types into a field. A bare key
 * never may while the user is in a text box, or every shortcut without a
 * modifier would be unreachable from the one place people spend their time —
 * writing. Alt is asked the same question as a bare key rather than waved
 * through: on macOS `Option+<letter>` types a character, so an Alt chord in a
 * field is the user writing.
 */
export const reachable = (chord: Chord, target: EventTarget | null): boolean => {
	if (chord.mod) return true;
	if (!(target instanceof HTMLElement)) return true;
	const name = target.tagName.toLowerCase();
	return !(
		name === 'input' ||
		name === 'textarea' ||
		name === 'select' ||
		target.isContentEditable
	);
};
