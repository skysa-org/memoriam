import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createAppRouter } from '../src/router.js';
import { createCollection } from '../src/store/collections.js';
import { db } from '../src/store/db.js';
import { createPassage } from '../src/store/passages.js';
import { over } from './support/database.js';
import { freshDatabase } from './support/db.js';

/**
 * The Library's screens, through the app's own router: adding a passage,
 * reading it, deleting it and taking that back, and leaving an edit unsaved.
 */

const open = (path: string) => {
	const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
	render(<RouterProvider router={router} />);
	return router;
};

describe('the Library', () => {
	it('adds a passage, and shows it on its own page and in the list', async () => {
		const user = userEvent.setup();
		open('/new');

		await user.type(await screen.findByRole('textbox', { name: 'Title' }), 'Ozymandias');
		await user.type(screen.getByRole('textbox', { name: 'Source' }), 'Shelley');
		await user.type(
			screen.getByRole('textbox', { name: 'Text' }),
			'I met a traveller from an antique land'
		);
		await user.click(screen.getByRole('button', { name: 'Add to library' }));

		expect(await screen.findByRole('heading', { name: 'Ozymandias' })).toBeTruthy();
		expect(screen.getByText('I met a traveller from an antique land')).toBeTruthy();

		await user.click(screen.getByRole('link', { name: 'Library' }));
		const row = await screen.findByRole('link', { name: /Ozymandias/ });
		expect(row.textContent).toContain('Shelley');
	});

	it('will not add a passage with no words', async () => {
		const user = userEvent.setup();
		open('/new');
		await user.type(await screen.findByRole('textbox', { name: 'Title' }), 'Nothing yet');
		const add = screen.getByRole('button', { name: 'Add to library' });
		expect((add as HTMLButtonElement).disabled).toBe(true);
	});

	it('takes back a delete from the notice it leaves', async () => {
		const user = userEvent.setup();
		const passage = await createPassage(db, {
			title: 'Psalm 23',
			reference: '',
			collection: '',
			text: 'The Lord is my shepherd',
		});
		open(`/passage/${passage.id}`);

		await user.click(await screen.findByRole('button', { name: 'Delete' }));
		const notice = await screen.findByRole('status');
		expect(notice.textContent).toContain('“Psalm 23” deleted.');
		expect(await db.notes.count()).toBe(0);

		await user.click(within(notice).getByRole('button', { name: 'Undo' }));
		expect(await screen.findByRole('link', { name: /Psalm 23/ })).toBeTruthy();
		expect(await db.notes.get(['local', passage.id])).toEqual(passage);
	});

	it('says so, in the error toast, when a delete cannot be taken back', async () => {
		const user = userEvent.setup();
		const passage = await createPassage(db, {
			title: 'Psalm 23',
			reference: '',
			collection: '',
			text: 'The Lord is my shepherd',
		});
		open(`/passage/${passage.id}`);
		await user.click(await screen.findByRole('button', { name: 'Delete' }));
		const notice = await screen.findByRole('status');

		// The restore's first read of the rows it puts back.
		const failing = vi.spyOn(db.notes, 'bulkGet').mockRejectedValueOnce(new Error('no'));
		await user.click(within(notice).getByRole('button', { name: 'Undo' }));
		const problem = await screen.findByRole('alert');
		failing.mockRestore();

		expect(problem.textContent).toContain(
			'That could not be undone. Reload and look again: nothing else was changed.'
		);
		// The tone the stylesheet marks an error by.
		expect(problem.dataset.toastTone).toBe('error');
		expect(await db.notes.count()).toBe(0);
	});

	it('asks before leaving an edit that was not saved', async () => {
		const user = userEvent.setup();
		const passage = await createPassage(db, {
			title: 'Psalm 23',
			reference: '',
			collection: '',
			text: 'The Lord is my shepherd',
		});
		open(`/edit/${passage.id}`);

		const title = await screen.findByRole('textbox', { name: 'Title' });
		await user.type(title, ', changed');
		await user.click(screen.getByRole('link', { name: 'Library' }));

		const asked = await screen.findByRole('alertdialog');
		await user.click(within(asked).getByRole('button', { name: 'Cancel' }));
		expect(screen.getByRole('textbox', { name: 'Title' })).toHaveProperty(
			'value',
			'Psalm 23, changed'
		);

		await user.click(screen.getByRole('link', { name: 'Library' }));
		await user.click(
			within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Discard' })
		);
		expect(await screen.findByRole('heading', { name: 'Library' })).toBeTruthy();
		expect((await db.notes.get(['local', passage.id]))?.title).toBe('Psalm 23');
	});

	it('names a collection that is there already, rather than make a second', async () => {
		const user = userEvent.setup();
		open('/library');

		await user.click(await screen.findByRole('button', { name: 'New collection' }));
		await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Psalms');
		await user.click(screen.getByRole('button', { name: 'Create' }));
		expect(await screen.findByRole('heading', { name: 'Psalms' })).toBeTruthy();

		await user.click(screen.getByRole('button', { name: 'New collection' }));
		await user.type(screen.getByRole('textbox', { name: 'Name' }), 'PSALMS');
		await user.click(screen.getByRole('button', { name: 'Create' }));
		expect((await screen.findByRole('alert')).textContent).toBe(
			'There is already a collection called “Psalms”.'
		);
		expect(await db.folders.count()).toBe(1);
	});

	it('shows a passage as the parts it is learnt in, under its sections’ names', async () => {
		const passage = await createPassage(db, {
			title: 'Psalm 23',
			reference: '',
			collection: '',
			text: '# Verse 1\nThe Lord is my shepherd;\nI shall not want.\n\n# Verse 2\nHe makes me lie down in green pastures.\n',
		});
		open(`/passage/${passage.id}`);

		expect(await screen.findByRole('heading', { level: 2, name: 'Verse 1' })).toBeTruthy();
		expect(screen.getByRole('heading', { level: 2, name: 'Verse 2' })).toBeTruthy();
		expect(screen.getByText('17 words · 2 parts')).toBeTruthy();
		expect(screen.getByText('He makes me lie down in green pastures.')).toBeTruthy();
	});

	it('says so when a passage is not there', async () => {
		open('/passage/no-such-id');
		expect(await screen.findByRole('heading', { name: 'Not in your library' })).toBeTruthy();
	});

	it('filters passages by title, source, and collection, with clear and empty state', async () => {
		const user = userEvent.setup();
		const psalms = await createCollection(db, 'Psalms');
		await createPassage(db, {
			title: 'Psalm 23',
			reference: 'KJV',
			collection: psalms.path,
			text: 'The Lord is my shepherd',
		});
		await createPassage(db, {
			title: 'Ozymandias',
			reference: 'Shelley',
			collection: '',
			text: 'I met a traveller from an antique land',
		});
		open('/library');

		const filter = await screen.findByRole('searchbox', { name: 'Filter passages' });
		await user.type(filter, 'shelley');
		expect(screen.getByRole('link', { name: /Ozymandias/ })).toBeTruthy();
		expect(screen.queryByRole('link', { name: /Psalm 23/ })).toBeNull();

		await user.click(screen.getByRole('button', { name: 'Clear filter' }));
		expect(screen.getByRole('link', { name: /Psalm 23/ })).toBeTruthy();
		expect(screen.getByRole('link', { name: /Ozymandias/ })).toBeTruthy();

		await user.type(filter, 'psalms');
		expect(screen.getByRole('link', { name: /Psalm 23/ })).toBeTruthy();
		expect(screen.queryByRole('link', { name: /Ozymandias/ })).toBeNull();

		await user.clear(filter);
		await user.type(filter, 'kingfisher');
		expect(screen.getByRole('status').textContent).toBe('No passages match “kingfisher”.');
	});

	it('shows a live word and part count in the editor, disables Save until changed, and saves on Mod+S', async () => {
		const user = userEvent.setup();
		const passage = await createPassage(db, {
			title: 'Psalm 23',
			reference: '',
			collection: '',
			text: 'The Lord is my shepherd',
		});
		open(`/edit/${passage.id}`);

		const save = await screen.findByRole('button', { name: 'Save' });
		expect((save as HTMLButtonElement).disabled).toBe(true);
		expect(screen.getByText('5 words · 1 part')).toBeTruthy();

		await user.type(screen.getByRole('textbox', { name: 'Text' }), '\n\nI shall not want');
		expect(screen.getByText('9 words · 2 parts')).toBeTruthy();
		expect((save as HTMLButtonElement).disabled).toBe(false);

		await user.keyboard('{Control>}s{/Control}');
		expect(await screen.findByRole('heading', { name: 'Psalm 23' })).toBeTruthy();
		expect(screen.getByText('9 words · 2 parts')).toBeTruthy();
	});

	it('returns to the previous screen on Cancel from /new, or /library with no history', async () => {
		const user = userEvent.setup();
		open('/');
		await screen.findByRole('heading', { name: 'Today' });
		await user.keyboard('{Control>}k{/Control}');
		await user.type(await screen.findByRole('combobox'), 'new passage');
		await user.keyboard('{Enter}');
		await screen.findByRole('heading', { name: 'New passage' });

		await user.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(await screen.findByRole('heading', { name: 'Today' })).toBeTruthy();
	});

	it('falls back to /library on Cancel from /new when there is no history', async () => {
		const user = userEvent.setup();
		open('/new');
		await screen.findByRole('heading', { name: 'New passage' });
		await user.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(await screen.findByRole('heading', { name: 'Library' })).toBeTruthy();
	});
});

describe('the Library over a database of its own', () => {
	it('adds, deletes and takes back there, and touches nothing in the app’s', async () => {
		const own = freshDatabase();
		const user = userEvent.setup();
		const router = createAppRouter(createMemoryHistory({ initialEntries: ['/new'] }));
		render(<RouterProvider router={router} />, over(own));

		await user.type(await screen.findByRole('textbox', { name: 'Title' }), 'Ozymandias');
		await user.type(
			screen.getByRole('textbox', { name: 'Text' }),
			'I met a traveller from an antique land'
		);
		await user.click(screen.getByRole('button', { name: 'Add to library' }));
		expect(await screen.findByRole('heading', { name: 'Ozymandias' })).toBeTruthy();
		const [added] = await own.notes.toArray();
		expect(added?.title).toBe('Ozymandias');

		await user.click(screen.getByRole('button', { name: 'Delete' }));
		const notice = await screen.findByRole('status');
		expect(await own.notes.count()).toBe(0);
		await user.click(within(notice).getByRole('button', { name: 'Undo' }));
		expect(await screen.findByRole('link', { name: /Ozymandias/ })).toBeTruthy();
		expect(await own.notes.count()).toBe(1);

		expect(await db.notes.count()).toBe(0);
		expect(await db.prefs.count()).toBe(0);
	});
});
