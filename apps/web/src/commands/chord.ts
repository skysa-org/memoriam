import { t } from '../i18n/t.js';

/**
 * A keyboard chord, both what the app listens for and what it prints, so the two
 * cannot drift apart (docs/ARCHITECTURE.md#chord-handling).
 */
export interface Chord {
	/** The key itself, lower-cased. `event.key`, not `event.code`. */
	readonly key: string;
	/** Cmd on a Mac, Ctrl everywhere else. */
	readonly mod: boolean;
	readonly shift: boolean;
	readonly alt: boolean;
}

const MODIFIERS = new Set(['mod', 'shift', 'alt']);

export const parseChord = (spec: string): Chord => {
	const parts = spec.split('+').map((part) => part.trim().toLowerCase());
	const key = parts[parts.length - 1] ?? '';
	const unknown = parts.slice(0, -1).filter((part) => !MODIFIERS.has(part));
	if (unknown.length > 0) {
		throw new Error(`${spec}: unknown modifier ${unknown.join(', ')} — use Mod, Shift or Alt`);
	}
	return {
		key,
		mod: parts.includes('mod'),
		shift: parts.includes('shift'),
		alt: parts.includes('alt'),
	};
};

/** The event a chord describes, modifiers and all. */
export interface ChordEvent {
	readonly key: string;
	readonly metaKey: boolean;
	readonly ctrlKey: boolean;
	readonly shiftKey: boolean;
	readonly altKey: boolean;
}

/**
 * Every modifier is checked, including the ones the chord does not want. A
 * chord of `Mod+K` that fired on `Mod+Shift+K` would swallow a shortcut the
 * browser or another chord has, and the user would meet it as one key doing two
 * things at random.
 */
export const matchesChord = (chord: Chord, event: ChordEvent): boolean =>
	event.key.toLowerCase() === chord.key &&
	(event.metaKey || event.ctrlKey) === chord.mod &&
	event.shiftKey === chord.shift &&
	event.altKey === chord.alt;

const onApple = (): boolean => {
	if (typeof navigator === 'undefined') return false;
	const data: unknown = (navigator as { userAgentData?: { platform?: string } }).userAgentData;
	const modern =
		typeof data === 'object' && data !== null && 'platform' in data
			? String((data as { platform?: string }).platform ?? '')
			: '';
	return /mac|iphone|ipad|ipod/i.test(`${modern} ${navigator.platform} ${navigator.userAgent}`);
};

const modKeyLabel = (apple = onApple()): string => (apple ? '⌘' : t('shell.keys.ctrl'));

const keyLabels = (): Record<string, string> => ({
	arrowup: '↑',
	arrowdown: '↓',
	arrowleft: '←',
	arrowright: '→',
	enter: '↵',
	escape: t('shell.keys.escape'),
	' ': t('shell.keys.space'),
});

/** A chord as the user's own keyboard spells it. */
export const chordLabel = (chord: Chord, apple = onApple()): string => {
	const key =
		keyLabels()[chord.key] ?? (chord.key.length === 1 ? chord.key.toUpperCase() : chord.key);
	const parts = [
		...(chord.mod ? [modKeyLabel(apple)] : []),
		...(chord.alt ? [apple ? '⌥' : t('shell.keys.alt')] : []),
		...(chord.shift ? [apple ? '⇧' : t('shell.keys.shift')] : []),
		key,
	];
	return apple ? parts.join('') : parts.join('+');
};
