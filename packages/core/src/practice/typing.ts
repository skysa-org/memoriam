import { firstKey } from '../passage/tokenize.js';
import { isNeighbour, type Neighbours } from './keyboard.js';

const OUTLINE_AFTER_MS = 5000;
const WORD_AFTER_MS = 8000;

const HESITATION_FLOOR_MS = 2000;
const HESITATION_FACTOR = 2.5;

/**
 * The wait before a word's first key that counts as a hesitation: 2.5 times
 * the typist's median time per word on what they know, and never under two
 * seconds (`docs/research.md` §3.7).
 */
export const hesitationThreshold = (medianMsPerWord?: number): number =>
	Math.max(HESITATION_FLOOR_MS, HESITATION_FACTOR * (medianMsPerWord ?? 0));

/** How a typed word went. */
export interface WordResult {
	/** A wrong key that was not a slip, or a hint: it was not recalled. */
	readonly missed: boolean;
	/** A wrong key next to the right one, which does not count. */
	readonly slipped: boolean;
	/** Its outline or the word was shown before it was typed. */
	readonly hinted: boolean;
	/** Its first key came after longer than the hesitation threshold. */
	readonly hesitated: boolean;
	/** From when it was the word to type until it was typed. */
	readonly ms: number;
}

type Hint = 'none' | 'outline' | 'word';

type Effect = 'none' | 'right' | 'wrong' | 'slip' | 'hint';

export interface Typing {
	/** The key each word is typed by (`Word.key`). */
	readonly keys: readonly string[];
	/** How each word typed so far went; the next to type is the one after. */
	readonly results: readonly WordResult[];
	/** When the word to type became it. */
	readonly since: number;
	/** When its first key came, right or wrong. */
	readonly firstKeyAt?: number;
	/** A wrong key on it: shown in red until its letter is typed. */
	readonly wrong?: 'miss' | 'slip';
	readonly hint: Hint;
	readonly effect: Effect;
}

export type TypingEvent =
	| Readonly<{ type: 'key'; key: string; at: number }>
	| Readonly<{ type: 'tick'; at: number }>
	| Readonly<{ type: 'hint'; at: number }>;

export interface TypingOptions {
	/** The wait that is a hesitation (`hesitationThreshold`). */
	readonly hesitationMs: number;
	/** The keyboard, for slips; none for a keyboard with keys, where there are none. */
	readonly neighbours?: Neighbours;
}

/** A pass over words typed by these keys, starting at `at`. */
export const startTyping = (keys: readonly string[], at: number): Typing => ({
	keys,
	results: [],
	since: at,
	hint: 'none',
	effect: 'none',
});

export const isTyped = (state: Typing): boolean => state.results.length >= state.keys.length;

const HINTS: readonly Hint[] = ['none', 'outline', 'word'];

const laterHint = (a: Hint, b: Hint): Hint => (HINTS.indexOf(a) >= HINTS.indexOf(b) ? a : b);

const hintAfter = (ms: number): Hint => {
	if (ms >= WORD_AFTER_MS) return 'word';
	return ms >= OUTLINE_AFTER_MS ? 'outline' : 'none';
};

const typed = (state: Typing, at: number, options: TypingOptions): Typing => {
	const firstKeyAt = state.firstKeyAt ?? at;
	const hinted = state.hint !== 'none';
	const result: WordResult = {
		missed: state.wrong === 'miss' || hinted,
		slipped: state.wrong === 'slip',
		hinted,
		hesitated: firstKeyAt - state.since > options.hesitationMs,
		ms: at - state.since,
	};
	return {
		keys: state.keys,
		results: [...state.results, result],
		since: at,
		hint: 'none',
		effect: 'right',
	};
};

const pressed = (state: Typing, key: string, at: number, options: TypingOptions): Typing => {
	const wanted = state.keys[state.results.length];
	const got = firstKey(key);
	if (wanted === undefined || got === undefined) return { ...state, effect: 'none' };
	const touched = { ...state, firstKeyAt: state.firstKeyAt ?? at };
	if (got === wanted) return typed(touched, at, options);
	if (state.wrong !== undefined) return { ...touched, effect: 'wrong' };
	const slip = options.neighbours !== undefined && isNeighbour(options.neighbours, wanted, got);
	return { ...touched, wrong: slip ? 'slip' : 'miss', effect: slip ? 'slip' : 'wrong' };
};

/** When a tick would next change the hint, or `undefined` when none can. */
export const nextHintAt = (state: Typing): number | undefined => {
	if (isTyped(state) || state.wrong !== undefined) return undefined;
	if (state.hint === 'none') return state.since + OUTLINE_AFTER_MS;
	return state.hint === 'outline' ? state.since + WORD_AFTER_MS : undefined;
};

/** Where a pass gets to after an event (docs/ARCHITECTURE.md#typing-details). */
export const typing = (state: Typing, event: TypingEvent, options: TypingOptions): Typing => {
	if (isTyped(state)) return { ...state, effect: 'none' };
	if (event.type === 'key') return pressed(state, event.key, event.at, options);
	if (state.wrong !== undefined) return { ...state, effect: 'none' };
	const hint =
		event.type === 'hint'
			? (HINTS[HINTS.indexOf(state.hint) + 1] ?? 'word')
			: laterHint(state.hint, hintAfter(event.at - state.since));
	return { ...state, hint, effect: hint === state.hint ? 'none' : 'hint' };
};
