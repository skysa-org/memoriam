import { chunkPassage, parsePassageFile } from '@memoriam/core';
import { isHidden, ROOT } from '@skysa/storage';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createAppRouter } from '../src/router.js';
import { addPsalm23 } from '../src/sample/psalm23.js';
import { db } from '../src/store/db.js';
import { createPassage } from '../src/store/passages.js';
import { isLive } from '../src/store/rowStates.js';

/**
 * The sample offered on an empty library: one tap adds Psalm 23 and opens
 * practice, and a second tap does not add it again.
 */

const OFFER = 'Try it with Psalm 23 (KJV)';

const open = (path: string) => {
	const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
	render(<RouterProvider router={router} />);
	return router;
};

const passages = async () =>
	(await db.notes.toArray()).filter((note) => isLive(note) && !isHidden(note.path));

describe('the sample passage', () => {
	it('is offered on an empty Today and an empty Library, and nowhere once one exists', async () => {
		const user = userEvent.setup();
		open('/');

		expect(await screen.findByText(/Nothing to learn yet/)).toBeTruthy();
		expect(screen.getByRole('button', { name: OFFER })).toBeTruthy();

		await user.click(screen.getByRole('link', { name: 'Library' }));
		expect(await screen.findByRole('heading', { name: 'Library' })).toBeTruthy();
		expect(screen.getByText(/Your library is empty/)).toBeTruthy();
		expect(screen.getByRole('button', { name: OFFER })).toBeTruthy();

		await createPassage(db, {
			title: 'Jesus wept',
			reference: '',
			collection: ROOT,
			text: 'Jesus wept.\n',
		});
		await waitFor(() => {
			expect(screen.queryByRole('button', { name: OFFER })).toBeNull();
		});

		await user.click(screen.getByRole('link', { name: 'Today' }));
		expect(await screen.findByRole('link', { name: 'Start' })).toBeTruthy();
		expect(screen.queryByRole('button', { name: OFFER })).toBeNull();
	});

	it('adds Psalm 23 through the usual path and opens its first practice pass', async () => {
		const user = userEvent.setup();
		open('/');

		await user.click(await screen.findByRole('button', { name: OFFER }));

		expect(await screen.findByRole('heading', { name: 'Psalm 23' })).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
		expect(screen.getByText('shepherd')).toBeTruthy();

		const [added] = await passages();
		expect(added?.title).toBe('Psalm 23');
		const parsed = parsePassageFile(added?.source ?? '');
		expect(parsed.source).toBe('Psalm 23 (KJV), public domain');
		expect(parsed.chunker).toBe(1);
		const cut = chunkPassage(parsed.body, parsed.chunker ?? 0);
		// One verse a chunk: the first pass is the opening line, and the words are the psalm's.
		expect(cut?.chunks).toHaveLength(6);
		expect(cut?.words).toHaveLength(118);

		await user.click(screen.getByRole('link', { name: 'Stop practising' }));
		await user.click(await screen.findByRole('link', { name: 'Library' }));
		const row = await screen.findByRole('link', { name: /Psalm 23/ });
		expect(row.textContent).toContain('Psalm 23 (KJV), public domain');
		expect(screen.queryByRole('button', { name: OFFER })).toBeNull();
		expect(await addPsalm23(db)).toBeUndefined();
		expect(await passages()).toHaveLength(1);
	});

	it('does not add a second copy when tapped twice', async () => {
		const [first, second] = await Promise.all([addPsalm23(db), addPsalm23(db)]);
		const added = [first, second].filter((row) => row !== undefined);
		expect(added).toHaveLength(1);
		expect(await addPsalm23(db)).toBeUndefined();
		expect(await passages()).toHaveLength(1);
		expect(added[0]?.id).toBe((await passages())[0]?.id);
	});
});
