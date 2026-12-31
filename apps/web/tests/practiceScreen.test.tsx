import { addDays, chunkPassage, localDay, parsePassageFile, readProgress } from '@memoriam/core';
import { ROOT } from '@skysa/storage';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { COARSE_POINTER } from '../src/components/ui/layout.js';
import { createAppRouter } from '../src/router.js';
import { db } from '../src/store/db.js';
import { createPassage } from '../src/store/passages.js';

/** Practising a passage, through the app's own router, typed as a keyboard types. */

afterEach(() => {
	vi.restoreAllMocks();
	Reflect.deleteProperty(window, 'matchMedia');
});

const mockPointer = (coarse: boolean) => {
	Object.defineProperty(window, 'matchMedia', {
		configurable: true,
		value: (query: string) => ({
			matches: query === COARSE_POINTER ? coarse : false,
			media: query,
			addEventListener: () => undefined,
			removeEventListener: () => undefined,
		}),
	});
};

const open = (path: string) => {
	const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
	render(<RouterProvider router={router} />);
	return router;
};

const add = () =>
	createPassage(db, {
		title: 'Jesus wept',
		reference: '',
		collection: ROOT,
		text: 'Jesus wept.\n',
	});

describe('practice', () => {
	it('learns a chunk pass by pass, and records each in the file', async () => {
		const user = userEvent.setup();
		const passage = await add();
		open(`/practice/${passage.id}`);

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		const capture = screen.getByRole('textbox', { name: 'Type the first letter of each word' });
		expect(document.activeElement).toBe(capture);

		await user.keyboard('jw');
		expect((await screen.findByRole('status')).textContent).toContain(
			'You recalled 2 of 2 words.'
		);
		// Clean and quick, each pass skips a level: 0, 2, 4, then the top.
		// One pass after another: each waits for the one before to be typed.
		const levels = await [2, 4, 5].reduce<Promise<string[]>>(async (before) => {
			const seen = await before;
			await user.keyboard('{Enter}jw');
			const status = await screen.findByRole('status');
			return [...seen, status.textContent];
		}, Promise.resolve([]));
		expect(levels.at(-1)).toContain('Learnt.');
		expect(levels.slice(0, -1).every((text) => !text.includes('Learnt.'))).toBe(true);

		await user.keyboard('{Enter}');
		expect(await screen.findByText(/Every part of this passage is learnt/)).toBeTruthy();
		// The last pass is written as the screen moves on: wait for it.
		await waitFor(async () => {
			const source = (await db.notes.get(['local', passage.id]))?.source ?? '';
			const [entry] = readProgress(parsePassageFile(source).progress).chunks.values();
			expect(entry?.level).toBe(5);
			expect(entry?.due).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		});
	});

	it('shows a word in red on a wrong letter, and counts it missed', async () => {
		const user = userEvent.setup();
		const passage = await add();
		open(`/practice/${passage.id}`);

		await user.click(await screen.findByRole('button', { name: 'Start' }));
		await user.keyboard('x');
		expect(document.querySelector('.chunk-word.wrong')?.textContent).toBe('Jesus');
		await user.keyboard('jw');
		expect((await screen.findByRole('status')).textContent).toContain(
			'You recalled 1 of 2 words.'
		);
	});

	it('says so when there is nothing left to learn', async () => {
		const passage = await add();
		const key = chunkPassage('Jesus wept.\n', 1)?.chunks[0]?.key ?? '';
		const learnt = passage.source.replace(
			'chunker: 1\n',
			`chunker: 1\nprogress:\n  ${key}: { level: 5, due: ${addDays(localDay(new Date()), 30)} }\n`
		);
		await db.notes.put({ ...passage, source: learnt });
		open(`/practice/${passage.id}`);
		expect(await screen.findByText(/Every part of this passage is learnt/)).toBeTruthy();
	});

	it('starts on the first typed letter on desktop, and triggers hints with ? and Space', async () => {
		const user = userEvent.setup();
		const passage = await add();
		open(`/practice/${passage.id}`);

		const capture = await screen.findByRole('textbox', {
			name: 'Type the first letter of each word',
		});
		expect(document.activeElement).toBe(capture);

		// Before Start, ? and Space do not start the pass.
		await user.keyboard('? ');
		expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();

		// Typing the first letter starts the pass and accepts the letter.
		await user.keyboard('j');
		expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
		const hintButton = screen.getByRole('button', { name: 'Hint' });
		expect(hintButton.querySelector('kbd.key-hint')?.textContent).toBe('?');
		expect(document.querySelector('.chunk-word.typed')?.textContent).toBe('Jesus');

		// ? shows the outline hint, Space promotes it to the full word hint.
		await user.keyboard('?');
		expect(document.querySelector('.chunk-word.outline')?.textContent).toBe('wept');
		await user.keyboard(' ');
		expect(document.querySelector('.chunk-word.hint')?.textContent).toBe('wept');

		await user.keyboard('w');
		expect((await screen.findByRole('status')).textContent).toContain(
			'You recalled 1 of 2 words.'
		);
	});

	it('waits for an explicit Start tap on coarse-pointer touch devices', async () => {
		mockPointer(true);
		const user = userEvent.setup();
		const passage = await add();
		open(`/practice/${passage.id}`);

		const capture = await screen.findByRole('textbox', {
			name: 'Type the first letter of each word',
		});
		expect(document.activeElement).not.toBe(capture);

		await user.click(screen.getByRole('button', { name: 'Start' }));
		expect(document.activeElement).toBe(capture);
		expect(screen.queryByRole('button', { name: 'Start' })).toBeNull();
	});
});
