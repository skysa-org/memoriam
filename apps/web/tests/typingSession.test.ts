import { chunkPassage, isTyped } from '@memoriam/core';
import { describe, expect, it, vi } from 'vitest';

import type { Pass } from '../src/practice/tasks.js';
import { createTypingSession, type SendContext } from '../src/practice/typingSession.js';

const words = chunkPassage('Jesus wept.\n', 1)?.words ?? [];
const KEYS = words.map((word) => word.key);

const PASS: Pass = {
	task: { kind: 'learn', id: 'p', chunk: 0 },
	span: { start: 0, end: 2 },
	level: 4,
	history: [],
	shown: ['placeholder', 'placeholder'],
};

const CONTEXT: SendContext = { options: { hesitationMs: 2000 }, spanStart: 0, words };

const key = (pressed: string, at: number) => ({ type: 'key', key: pressed, at }) as const;

const completes = ({ before, after }: ReturnType<ReturnType<typeof createTypingSession>['send']>) =>
	!isTyped(before) && isTyped(after) && after.keys.length > 0;

describe('a typing session', () => {
	it('starts with no pass, and holds the pass and count it is started with', () => {
		const session = createTypingSession();
		expect(session.get().pass).toBeUndefined();
		expect(session.get().count).toBe(0);
		session.start(PASS, 1, KEYS, 0);
		expect(session.get()).toMatchObject({ pass: PASS, count: 1, message: '' });
		expect(session.get().typing.keys).toEqual(KEYS);
	});

	it('says where the pass was before the events sent and is after them', () => {
		const session = createTypingSession();
		session.start(PASS, 1, KEYS, 0);
		const { before, after } = session.send([key('j', 10)], CONTEXT);
		expect(before.results).toHaveLength(0);
		expect(after.results).toHaveLength(1);
		expect(session.get().typing).toBe(after);
	});

	it('completes the pass once, in the batch that types its last word', () => {
		const session = createTypingSession();
		session.start(PASS, 1, KEYS, 0);
		const sent = [
			session.send([key('j', 10)], CONTEXT),
			session.send([key('w', 20), key('x', 30)], CONTEXT),
			session.send([key('j', 40)], CONTEXT),
			session.send([{ type: 'tick', at: 9000 }], CONTEXT),
			session.send([{ type: 'hint', at: 9100 }], CONTEXT),
		];
		expect(sent.map(completes)).toEqual([false, true, false, false, false]);
	});

	it('changes nothing for events after the pass is typed', () => {
		const session = createTypingSession();
		session.start(PASS, 1, KEYS, 0);
		session.send([key('j', 10), key('w', 20)], CONTEXT);
		const { results } = session.get().typing;
		const sent = session.send(
			[key('j', 30), { type: 'tick', at: 9000 }, { type: 'hint', at: 9100 }],
			CONTEXT
		);
		expect(completes(sent)).toBe(false);
		expect(session.get().typing.results).toBe(results);
		expect(session.get().typing.hint).toBe('none');
		const settled = session.get();
		session.send([key('w', 40)], CONTEXT);
		expect(session.get()).toBe(settled);
	});

	it('keeps the same snapshot, and tells nobody, when nothing changed', () => {
		const session = createTypingSession();
		session.start(PASS, 1, KEYS, 0);
		session.send([{ type: 'tick', at: 100 }], CONTEXT);
		const held = session.get();
		const listener = vi.fn();
		session.subscribe(listener);
		session.send([{ type: 'tick', at: 200 }], CONTEXT);
		expect(session.get()).toBe(held);
		expect(listener).not.toHaveBeenCalled();
		session.send([key('j', 300)], CONTEXT);
		expect(session.get()).not.toBe(held);
		expect(listener).toHaveBeenCalledTimes(1);
	});

	it('announces a miss, and keeps it while only a tick clears the effect', () => {
		const session = createTypingSession();
		session.start(PASS, 1, KEYS, 0);
		session.send([key('x', 10)], CONTEXT);
		expect(session.get().message).toBe('You missed the word Jesus.');
		session.send([{ type: 'tick', at: 20 }], CONTEXT);
		expect(session.get().message).toBe('You missed the word Jesus.');
		session.send([key('j', 30)], CONTEXT);
		expect(session.get().message).toBe('');
	});

	it('starts each pass afresh, with the count it is given', () => {
		const session = createTypingSession();
		session.start(PASS, 1, KEYS, 0);
		session.send([key('j', 10), key('w', 20)], CONTEXT);
		session.start(PASS, 2, KEYS, 30);
		expect(session.get()).toMatchObject({ count: 2, message: '' });
		expect(session.get().typing.results).toHaveLength(0);
	});
});
