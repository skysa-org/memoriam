import {
	addDays,
	chunkPassage,
	localDay,
	parsePassageFile,
	readActivity,
	readProgress,
} from '@memoriam/core';
import { ROOT } from '@skysa/storage';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { COARSE_POINTER } from '../src/components/ui/layout.js';
import { ClockProvider } from '../src/framework/time.js';
import { createAppRouter } from '../src/router.js';
import { db } from '../src/store/db.js';
import { createPassage } from '../src/store/passages.js';
import type * as Practice from '../src/store/practice.js';
import { recordPass, recordPractice } from '../src/store/practice.js';
import { readSettings, saveSetting } from '../src/store/settings.js';
import { type FakeClock, fakeClock } from './support/fakeClock.js';

/** The day's practice, from Today, through the app's own router. */

vi.mock('../src/store/practice.js', async (importOriginal) => {
	const actual = await importOriginal<typeof Practice>();
	return {
		...actual,
		recordPass: vi.fn(actual.recordPass),
		recordPractice: vi.fn(actual.recordPractice),
	};
});

const open = (path: string) => {
	const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
	render(<RouterProvider router={router} />);
	return router;
};

const TEXT = 'Jesus wept.\n';
const KEY = chunkPassage(TEXT, 1)?.chunks[0]?.key ?? '';
const today = () => localDay(new Date());

/** A passage of one chunk, with `entry` as its progress, if any. */
const add = async (entry?: string) => {
	const passage = await createPassage(db, {
		title: 'Jesus wept',
		reference: '',
		collection: ROOT,
		text: TEXT,
	});
	if (entry === undefined) return passage;
	const source = passage.source.replace(
		'chunker: 1\n',
		`chunker: 1\nprogress:\n  ${KEY}: ${entry}\n`
	);
	await db.notes.put({ ...passage, source });
	return { ...passage, source };
};

const progressOf = async (id: string) => {
	const source = (await db.notes.get(['local', id]))?.source ?? '';
	return readProgress(parsePassageFile(source).progress).chunks.get(KEY);
};

describe('Today', () => {
	it('says what there is to do, and starts it', async () => {
		const user = userEvent.setup();
		await add();
		open('/');
		expect(await screen.findByText('0 of 2 new words')).toBeTruthy();
		await user.click(screen.getByRole('link', { name: 'Start' }));
		expect(await screen.findByText(/Learning · Part 1 of 1/)).toBeTruthy();
	});

	it('names the passage that is next, and gives none of its words away', async () => {
		await add(`{ level: 5, due: ${today()} }`);
		open('/');
		expect(await screen.findByText('Up next · Review')).toBeTruthy();
		expect(screen.getByRole('heading', { name: 'Jesus wept' })).toBeTruthy();
		const shapes = document.querySelector('.word-shapes');
		expect(shapes?.getAttribute('aria-hidden')).toBe('true');
		expect(shapes?.children).toHaveLength(2);
		expect(shapes?.textContent).toBe('');
	});

	it('says when the day is done', async () => {
		await add(`{ level: 5, due: ${addDays(today(), 30)} }`);
		open('/');
		expect(await screen.findByText(/You are done for today/)).toBeTruthy();
		expect(screen.queryByRole('link', { name: 'Start' })).toBeNull();
	});
});

describe('the day’s session', () => {
	it('shows how far through it is, a pass typed counting as half a step', async () => {
		const user = userEvent.setup();
		await add(`{ level: 5, due: ${today()} }`);
		open('/session');
		const bar = await screen.findByRole<HTMLProgressElement>('progressbar', {
			name: 'Progress through the session',
		});
		expect([bar.value, bar.max]).toEqual([0, 1]);
		await user.click(screen.getByRole('button', { name: 'Start' }));
		await user.keyboard('jw');
		expect([bar.value, bar.max]).toEqual([0.5, 1]);
	});

	it('reviews a chunk that is due, and schedules the next review', async () => {
		const user = userEvent.setup();
		const passage = await add(`{ level: 5, due: ${today()} }`);
		open('/');
		expect(await screen.findByText('0 of 1 review')).toBeTruthy();
		await user.click(screen.getByRole('link', { name: 'Start' }));
		expect(await screen.findByText(/Review · Part 1 of 1/)).toBeTruthy();
		// Bare: nothing to see until it is typed, and the caret is not a word.
		expect(document.querySelectorAll('.chunk-view .chunk-word')).toHaveLength(0);
		expect(document.querySelector('.chunk-caret')?.getAttribute('aria-hidden')).toBe('true');

		await user.click(screen.getByRole('button', { name: 'Start' }));
		await user.keyboard('jw');
		expect(await screen.findByText(/^Next review in \d+ days?\.$/)).toBeTruthy();
		const entry = await progressOf(passage.id);
		expect(entry?.level).toBe(5);
		expect(entry?.reps).toBe(1);
		expect(entry?.stability).toBeGreaterThan(0);
		expect((entry?.due ?? '') > today()).toBe(true);

		await user.keyboard('{Enter}');
		expect(await screen.findByText('You reviewed 1 part.')).toBeTruthy();
		const year = await db.notes
			.where('path')
			.equals(`.memoriam/activity-${today().slice(0, 4)}.md`)
			.first();
		const [day] = readActivity(year?.source ?? '').days.values();
		expect(day?.reviews).toBe(1);
		expect(day?.started).toBe(0);
	});

	it('learns a chunk forgotten at review again, once the reviews are done', async () => {
		const user = userEvent.setup();
		const passage = await add(`{ level: 5, due: ${today()} }`);
		open('/session');

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		// One word of two missed: forgotten.
		await user.keyboard('xjw');
		expect(await screen.findByText(/comes back after your reviews/)).toBeTruthy();
		await waitFor(async () => {
			expect((await progressOf(passage.id))?.level).toBe(3);
		});
		const due = (await progressOf(passage.id))?.due;

		await user.keyboard('{Enter}');
		expect(await screen.findByText(/Learning again · Part 1 of 1/)).toBeTruthy();
		expect(screen.getByRole('img', { name: 'Level 3 of 5' })).toBeTruthy();
		// Clean and quick: up two levels, then a clean pass at the top.
		await user.keyboard('jw');
		await screen.findByText('Next time, more words are hidden.');
		await user.keyboard('{Enter}jw');
		expect(await screen.findByText(/^Learned again\./)).toBeTruthy();
		await user.keyboard('{Enter}');
		expect(await screen.findByText('You reviewed 1 part.')).toBeTruthy();
		await waitFor(async () => {
			const entry = await progressOf(passage.id);
			expect(entry?.level).toBe(5);
			// Its review stays where the lapse put it.
			expect(entry?.due).toBe(due);
		});
	});

	it('announces a miss and a hint without naming a word still hidden', async () => {
		const user = userEvent.setup();
		// Level 4 hides every word as a placeholder, so a leak would be on screen.
		await add('{ level: 4 }');
		open('/session');

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		const hidden = () => [...document.querySelectorAll('.chunk-word')];
		expect(hidden().map((word) => word.getAttribute('aria-hidden'))).toEqual(['true', 'true']);
		expect(
			screen.getByRole('textbox', { name: 'Type the first letter of each word' })
		).toBeTruthy();

		await user.keyboard('x');
		const missed = await screen.findByText('You missed the word Jesus.');
		expect(missed.getAttribute('aria-live')).toBe('polite');
		expect(missed.textContent).not.toContain('wept');
		const wept = hidden().find((word) => word.textContent === 'wept');
		expect(wept?.getAttribute('aria-hidden')).toBe('true');

		// The missed word is still typed, then a hint is asked for.
		await user.keyboard('j');
		await user.click(screen.getByRole('button', { name: 'Hint' }));
		const outlined = await screen.findByText('A hint appeared: the word is outlined.');
		expect(outlined.closest('[aria-live="polite"]')).toBeTruthy();
		expect(outlined.textContent).not.toContain('wept');

		await user.click(screen.getByRole('button', { name: 'Hint' }));
		const shown = await screen.findByText('A hint appeared: the word is wept.');
		expect(shown.getAttribute('aria-live')).toBe('polite');
		expect(
			screen.getByRole('textbox', { name: 'Type the first letter of each word' })
		).toBeTruthy();
	});

	it('does not announce a miss for a touch slip followed by another wrong key', async () => {
		vi.stubGlobal('matchMedia', (query: string) => ({
			matches: query === COARSE_POINTER,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn(),
		}));
		onTestFinished(() => {
			vi.unstubAllGlobals();
		});
		const user = userEvent.setup();
		await saveSetting(db, 'slips', true);
		await add('{ level: 4 }');
		open('/session');

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		const feedback = document.querySelector('.practice-stage [aria-live="polite"]');
		await user.keyboard('h'); // Next to J on the touch keyboard.
		expect(document.querySelector('.chunk-word.current.wrong')?.textContent).toBe('Jesus');
		expect(feedback?.textContent).toBe('');

		await user.keyboard('x');
		expect(feedback?.textContent).toBe('');
	});

	it('announces a miss when one input event has the wrong letter then the right one', async () => {
		const user = userEvent.setup();
		await add('{ level: 4 }');
		open('/session');

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		const capture = screen.getByRole('textbox', { name: 'Type the first letter of each word' });
		fireEvent.input(capture, { target: { value: 'xj' } });
		expect(document.querySelector('.chunk-word.current')?.textContent).toBe('wept');
		const missed = screen.getByText('You missed the word Jesus.');
		expect(missed.getAttribute('aria-live')).toBe('polite');

		fireEvent.input(capture, { target: { value: 'xw' } });
		expect(screen.getByText('You recalled 0 of 2 words.')).toBeTruthy();
		expect(screen.getByText('You missed the word wept.').getAttribute('aria-live')).toBe(
			'polite'
		);
	});

	it('says so when there is nothing to do', async () => {
		await add(`{ level: 5, due: ${addDays(today(), 30)} }`);
		open('/session');
		expect(await screen.findByText('There is nothing to practice right now.')).toBeTruthy();
	});
});

describe('Settings', () => {
	it('keeps each change on the device', async () => {
		const user = userEvent.setup();
		open('/');
		await user.click(await screen.findByRole('link', { name: 'Settings' }));
		await user.selectOptions(await screen.findByLabelText('New words a day'), '80 words');
		await user.selectOptions(screen.getByLabelText('Recall to aim for'), '95%');
		await user.click(screen.getByLabelText('Forgive slips of the finger'));
		await waitFor(async () => {
			const settings = await readSettings(db);
			expect(settings.newWords).toBe(80);
			expect(settings.retention).toBe(0.95);
			expect(settings.slips).toBe(false);
		});
		expect(screen.getByLabelText<HTMLSelectElement>('New words a day').value).toBe('80');
	});
});

describe('recording a pass, in StrictMode', () => {
	const TWO = 'Jesus wept.\n\nJohn ran.\n';
	const [FIRST = '', SECOND = ''] = chunkPassage(TWO, 1)?.chunks.map((chunk) => chunk.key) ?? [];

	beforeEach(() => {
		vi.mocked(recordPass).mockReset();
		vi.mocked(recordPractice).mockReset();
	});

	const openStrict = (path: string) => {
		const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
		render(
			<StrictMode>
				<RouterProvider router={router} />
			</StrictMode>
		);
	};

	/** A passage of two chunks, both due for review today. */
	const addTwoDue = async () => {
		const passage = await createPassage(db, {
			title: 'Two',
			reference: '',
			collection: ROOT,
			text: TWO,
		});
		const source = passage.source.replace(
			'chunker: 1\n',
			`chunker: 1\nprogress:\n  ${FIRST}: { level: 5, due: ${today()} }\n  ${SECOND}: { level: 5, due: ${today()} }\n`
		);
		await db.notes.put({ ...passage, source });
		return passage;
	};

	const keysWritten = () => vi.mocked(recordPass).mock.calls.map(([, pass]) => pass.key);

	/** Long enough for any write the pass set off to have been made. */
	const settle = () =>
		new Promise<void>((resolve) => {
			setTimeout(resolve, 600);
		});

	it('writes a finished pass exactly once', async () => {
		const user = userEvent.setup();
		const passage = await add('{ level: 4 }');
		openStrict('/session');

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		await user.keyboard('jw');
		expect(await screen.findByText('You recalled 2 of 2 words.')).toBeTruthy();
		await waitFor(async () => {
			expect((await progressOf(passage.id))?.level).toBe(5);
		});
		await settle();
		expect(keysWritten()).toEqual([KEY]);
		expect(recordPractice).not.toHaveBeenCalled();
	});

	it('writes once when the last two letters come in one input event', async () => {
		const user = userEvent.setup();
		await add('{ level: 4 }');
		openStrict('/session');

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		const capture = screen.getByRole('textbox', { name: 'Type the first letter of each word' });
		fireEvent.input(capture, { target: { value: 'jw' } });
		expect(await screen.findByText('You recalled 2 of 2 words.')).toBeTruthy();
		await settle();
		expect(keysWritten()).toEqual([KEY]);
	});

	it('writes a pass begun by its first letter, without Start, once and as its own', async () => {
		const user = userEvent.setup();
		const passage = await add(`{ level: 5, due: ${today()} }`);
		openStrict('/session');

		await screen.findByRole('button', { name: 'Start' });
		await user.keyboard('jw');
		expect(await screen.findByText(/^Next review in \d+ days?\.$/)).toBeTruthy();
		expect((await progressOf(passage.id))?.reps).toBe(1);
		await settle();
		expect(keysWritten()).toEqual([KEY]);
	});

	it('writes a second pass once more, for its own chunk', async () => {
		const user = userEvent.setup();
		await addTwoDue();
		openStrict('/session');

		await screen.findByRole('button', { name: 'Start' });
		await user.keyboard('jw');
		expect(await screen.findByText(/^Next review in \d+ days?\.$/)).toBeTruthy();
		await user.keyboard('{Enter}');
		expect(await screen.findByText(/Review · Part 2 of 2/)).toBeTruthy();
		expect(screen.queryByText(/^Next review in/)).toBeNull();
		await user.keyboard('jr');
		expect(await screen.findByText(/^Next review in \d+ days?\.$/)).toBeTruthy();
		await settle();
		expect(keysWritten()).toEqual([FIRST, SECOND]);
	});

	it('says a write failed, and shows no next review for that pass', async () => {
		const user = userEvent.setup();
		await addTwoDue();
		vi.mocked(recordPass)
			.mockImplementationOnce(vi.mocked(recordPass).getMockImplementation() ?? recordPass)
			.mockResolvedValueOnce({ ok: false, reason: 'changed' });
		openStrict('/session');

		await screen.findByRole('button', { name: 'Start' });
		await user.keyboard('jw');
		expect(await screen.findByText(/^Next review in \d+ days?\.$/)).toBeTruthy();
		await user.keyboard('{Enter}jr');
		expect(
			await screen.findByText('Pass not saved. The passage’s words changed during practice.')
		).toBeTruthy();
		// The first pass's review is its own: the second, unsaved, has none to show.
		expect(screen.getByText('You recalled 2 of 2 words.')).toBeTruthy();
		expect(screen.queryByText(/^Next review in/)).toBeNull();
		expect(keysWritten()).toEqual([FIRST, SECOND]);
	});

	it('writes nothing more for a tick or a key after the pass is typed', async () => {
		const user = userEvent.setup();
		await add('{ level: 4 }');
		openStrict('/session');

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		await user.keyboard('jw');
		expect(await screen.findByText('You recalled 2 of 2 words.')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Hint' })).toBeNull();
		const capture = screen.getByRole('textbox', { name: 'Type the first letter of each word' });
		fireEvent.input(capture, { target: { value: 'j' } });
		await settle();
		expect(keysWritten()).toEqual([KEY]);
	});
});

describe('hints, woken when they are due', () => {
	const OUTLINED = 'A hint appeared: the word is outlined.';

	/** A clock that also counts the timers armed on it and not yet run or canceled. */
	const countedClock = (): FakeClock & Readonly<{ armed: () => number }> => {
		const clock = fakeClock();
		const live = new Set<number>();
		const made = { count: 0 };
		return {
			...clock,
			setTimer: (cb, ms) => {
				made.count += 1;
				const id = made.count;
				live.add(id);
				const cancel = clock.setTimer(() => {
					live.delete(id);
					cb();
				}, ms);
				return () => {
					live.delete(id);
					cancel();
				};
			},
			armed: () => live.size,
		};
	};

	const openTimed = (path: string, clock: FakeClock) => {
		const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
		render(
			<ClockProvider clock={clock}>
				<RouterProvider router={router} />
			</ClockProvider>
		);
	};

	const advance = (clock: FakeClock, ms: number) => {
		act(() => {
			clock.advance(ms);
		});
	};

	const capture = () =>
		screen.getByRole('textbox', { name: 'Type the first letter of each word' });

	it('outlines the word after five seconds idle, and shows it after eight, and not before', async () => {
		const user = userEvent.setup();
		const clock = fakeClock();
		await add('{ level: 4 }');
		openTimed('/session', clock);

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		advance(clock, 4999);
		expect(screen.queryByText(OUTLINED)).toBeNull();
		advance(clock, 1);
		expect(screen.getByText(OUTLINED)).toBeTruthy();
		advance(clock, 2999);
		expect(screen.queryByText('A hint appeared: the word is Jesus.')).toBeNull();
		advance(clock, 1);
		expect(screen.getByText('A hint appeared: the word is Jesus.')).toBeTruthy();
	});

	it('waits again from the start for each word typed', async () => {
		const user = userEvent.setup();
		const clock = fakeClock();
		await add('{ level: 4 }');
		openTimed('/session', clock);

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		advance(clock, 4000);
		await user.keyboard('j');
		advance(clock, 4999);
		expect(screen.queryByText(OUTLINED)).toBeNull();
		advance(clock, 1);
		expect(screen.getByText(OUTLINED)).toBeTruthy();
	});

	it('arms no clock once the pass is typed', async () => {
		const user = userEvent.setup();
		const clock = countedClock();
		await add('{ level: 4 }');
		openTimed('/session', clock);

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		expect(clock.armed()).toBe(1);
		await user.keyboard('jw');
		expect(await screen.findByText('You recalled 2 of 2 words.')).toBeTruthy();
		expect(clock.armed()).toBe(0);
		advance(clock, 10_000);
		expect(screen.queryByText(OUTLINED)).toBeNull();
		expect(clock.armed()).toBe(0);
	});

	it('keeps the focus where it is as the screen draws again', async () => {
		const user = userEvent.setup();
		const clock = fakeClock();
		await add('{ level: 4 }');
		openTimed('/session', clock);

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		expect(document.activeElement).toBe(capture());
		advance(clock, 5000);
		expect(screen.getByText(OUTLINED)).toBeTruthy();
		expect(document.activeElement).toBe(capture());

		const hint = screen.getByRole('button', { name: 'Hint' });
		act(() => {
			hint.focus();
		});
		advance(clock, 3000);
		expect(screen.getByText('A hint appeared: the word is Jesus.')).toBeTruthy();
		expect(document.activeElement).toBe(hint);
	});

	it('triggers a hint on ?, ignores Space and modified or repeating ?, and shows the ? key cue', async () => {
		const user = userEvent.setup();
		await add('{ level: 4 }');
		open('/session');

		await screen.findByRole('button', { name: 'Start' });
		// Before Start, ? does nothing.
		await user.keyboard('?');
		expect(screen.queryByText(OUTLINED)).toBeNull();

		await user.click(screen.getByRole('button', { name: 'Start' }));
		const hintButton = screen.getByRole('button', { name: 'Hint' });
		expect(hintButton.querySelector('kbd.button-key')?.textContent).toBe('?');

		const input = capture();
		// Space, repeat, composing, and modified ? are ignored.
		await user.keyboard(' ');
		fireEvent.keyDown(input, { key: '?', repeat: true });
		fireEvent.keyDown(input, { key: '?', ctrlKey: true });
		fireEvent.keyDown(input, { key: '?', metaKey: true });
		fireEvent.keyDown(input, { key: '?', altKey: true });
		fireEvent.compositionStart(input);
		fireEvent.keyDown(input, { key: '?' });
		fireEvent.compositionEnd(input);
		expect(screen.queryByText(OUTLINED)).toBeNull();

		// Plain ? (with Shift, as typed on a keyboard) outlines then shows the word.
		await user.keyboard('?');
		expect(await screen.findByText(OUTLINED)).toBeTruthy();
		await user.keyboard('?');
		expect(await screen.findByText('A hint appeared: the word is Jesus.')).toBeTruthy();
	});

	it('returns focus to the capture input when Hint is activated from the keyboard', async () => {
		const user = userEvent.setup();
		await add('{ level: 4 }');
		open('/session');

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		const hintButton = screen.getByRole('button', { name: 'Hint' });
		act(() => {
			hintButton.focus();
		});
		expect(document.activeElement).toBe(hintButton);

		await user.keyboard('{Enter}');
		expect(await screen.findByText(OUTLINED)).toBeTruthy();
		expect(document.activeElement).toBe(capture());

		act(() => {
			hintButton.focus();
		});
		await user.keyboard(' ');
		expect(await screen.findByText('A hint appeared: the word is Jesus.')).toBeTruthy();
		expect(document.activeElement).toBe(capture());
	});
});
