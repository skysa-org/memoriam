import {
	type ChunkedPassage,
	startTyping,
	type Typing,
	typing,
	type TypingEvent,
} from '@memoriam/core';
import { createStore } from '@skysa/client';

import { announcementOf } from './ChunkView.js';
import type { Pass } from './tasks.js';

type TypingSnapshot = Readonly<{
	typing: Typing;
	message: string;
	pass: Pass | undefined;
	count: number;
}>;

/** What `send` reads from the screen: the typing options, and the words to announce. */
export type SendContext = Readonly<{
	options: Parameters<typeof typing>[2];
	/** The pass's first word's index in the passage. */
	spanStart: number;
	words: ChunkedPassage['words'] | undefined;
}>;

export interface TypingSession {
	readonly subscribe: (listener: () => void) => () => void;
	/** Where the pass has got, what was announced, and the pass and count `start` was last given. */
	readonly get: () => TypingSnapshot;
	/** Begin typing `pass`, the `count`th of the session, over words typed by `keys`. */
	readonly start: (pass: Pass, count: number, keys: readonly string[], startAt: number) => void;
	/** Apply each event in turn, at once, and say where the pass was before them and is after. */
	readonly send: (
		events: readonly TypingEvent[],
		context: SendContext
	) => Readonly<{ before: Typing; after: Typing }>;
}

type Capture = readonly [typed: Typing, message: string];

const sameTyping = (a: Typing, b: Typing): boolean =>
	a.keys === b.keys &&
	a.results === b.results &&
	a.since === b.since &&
	a.firstKeyAt === b.firstKeyAt &&
	a.wrong === b.wrong &&
	a.hint === b.hint &&
	a.effect === b.effect;

const INITIAL: TypingSnapshot = {
	typing: startTyping([], 0),
	message: '',
	pass: undefined,
	count: 0,
};

/** A practice session's typing, held outside React so a handler reads what it has just done. */
export const createTypingSession = (): TypingSession => {
	const held = createStore<TypingSnapshot>(INITIAL);

	const start: TypingSession['start'] = (pass, count, keys, startAt) => {
		held.set({ typing: startTyping(keys, startAt), message: '', pass, count });
	};

	const send: TypingSession['send'] = (events, { options, spanStart, words }) => {
		const current = held.get();
		const before = current.typing;
		const [after, announced] = events.reduce<Capture>(
			([state, message], event) => {
				const typed = typing(state, event, options);
				const word = words?.[spanStart + typed.results.length]?.text;
				return [typed, announcementOf(typed, word) || message];
			},
			[before, '']
		);
		const message = announced || (after.results === before.results ? current.message : '');
		const changed = !sameTyping(after, before) || message !== current.message;
		if (changed) held.set({ ...current, typing: after, message });
		return { before, after };
	};

	return { subscribe: held.subscribe, get: held.get, start, send };
};
