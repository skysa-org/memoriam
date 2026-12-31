import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode, StrictMode, useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { parseChord } from '../src/commands/chord.js';
import {
	CommandsProvider,
	useCommand,
	useCommands,
	useShortcuts,
} from '../src/commands/context.js';
import { ConfirmDialog } from '../src/components/ui/ConfirmDialog.js';
import { NameDialog } from '../src/components/ui/NameDialog.js';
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
	}, 30_000);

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

	it('asks about a second way out while asking about the first, and strands neither', async () => {
		const user = userEvent.setup();
		const passage = await createPassage(db, {
			title: 'Psalm 23',
			reference: '',
			collection: '',
			text: 'The Lord is my shepherd',
		});
		const router = open(`/edit/${passage.id}`);

		await user.type(await screen.findByRole('textbox', { name: 'Title' }), ', changed');
		const first = router.navigate({ to: '/library' });
		await screen.findByRole('alertdialog');
		const second = router.navigate({ to: '/settings' });
		await user.click(
			within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Discard' })
		);
		await Promise.all([first, second]);

		expect(await screen.findByRole('heading', { name: 'Settings' })).toBeTruthy();
		await user.click(screen.getByRole('link', { name: 'Library' }));
		expect(await screen.findByRole('heading', { name: 'Library' })).toBeTruthy();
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

	it('shows a passage as the parts it is learned in, under its sections’ names', async () => {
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

	it('filters passages by title, source, and collection, and clears with Escape or the clear button', async () => {
		const user = userEvent.setup();
		open('/library');
		await screen.findByRole('heading', { name: 'Library' });
		expect(screen.queryByRole('searchbox', { name: 'Filter passages' })).toBeNull();

		const created = await createCollection(db, 'Sonnets');
		if (!created.ok) throw new Error('expected collection');
		await createPassage(db, {
			title: 'Ozymandias',
			reference: 'Percy Bysshe Shelley',
			collection: '',
			text: 'I met a traveller from an antique land',
		});
		await createPassage(db, {
			title: 'Shall I compare thee',
			reference: 'Sonnet 18',
			collection: created.path,
			text: 'Shall I compare thee to a summer’s day?',
		});

		const filter = await screen.findByRole<HTMLInputElement>('searchbox', {
			name: 'Filter passages',
		});

		await user.type(filter, 'SHELLEY');
		expect(screen.getByRole('link', { name: /Ozymandias/ })).toBeTruthy();
		expect(screen.queryByRole('link', { name: /Shall I compare thee/ })).toBeNull();

		await user.click(screen.getByRole('button', { name: 'Clear filter' }));
		expect(filter.value).toBe('');
		expect(screen.getByRole('link', { name: /Shall I compare thee/ })).toBeTruthy();

		await user.type(filter, 'sonnets');
		expect(screen.getByRole('link', { name: /Shall I compare thee/ })).toBeTruthy();
		expect(screen.queryByRole('link', { name: /Ozymandias/ })).toBeNull();

		await user.clear(filter);
		await user.type(filter, 'no-such-passage');
		expect(screen.getByRole('status').textContent).toBe('Nothing matches “no-such-passage”.');
		expect(screen.queryByRole('link', { name: /Ozymandias/ })).toBeNull();

		await user.keyboard('{Escape}');
		expect(filter.value).toBe('');
		expect(screen.getByRole('link', { name: /Ozymandias/ })).toBeTruthy();
		expect(screen.getByRole('link', { name: /Shall I compare thee/ })).toBeTruthy();
	});

	it('keeps a collection whole while filtering, and shows a collection that matches by name', async () => {
		const user = userEvent.setup();
		open('/library');
		await screen.findByRole('heading', { name: 'Library' });

		const sonnets = await createCollection(db, 'Sonnets');
		if (!sonnets.ok) throw new Error('expected collection');
		const empty = await createCollection(db, 'Psalms');
		if (!empty.ok) throw new Error('expected collection');
		await createPassage(db, {
			title: 'Shall I compare thee',
			reference: 'Sonnet 18',
			collection: sonnets.path,
			text: 'Shall I compare thee to a summer’s day?',
		});
		await createPassage(db, {
			title: 'My mistress’ eyes',
			reference: 'Sonnet 130',
			collection: sonnets.path,
			text: 'My mistress’ eyes are nothing like the sun',
		});

		const filter = await screen.findByRole('searchbox', { name: 'Filter passages' });
		await user.type(filter, 'Sonnet 18');
		expect(screen.getByRole('link', { name: /Shall I compare thee/ })).toBeTruthy();
		expect(screen.queryByRole('link', { name: /My mistress/ })).toBeNull();
		const section = screen
			.getByRole('heading', { level: 2, name: 'Sonnets' })
			.closest('section');
		if (section === null) throw new Error('expected section');
		expect(within(section).getByText('2 passages')).toBeTruthy();

		await user.click(screen.getByRole('button', { name: 'Delete Sonnets' }));
		const dialog = await screen.findByRole('alertdialog', { name: 'Delete “Sonnets”?' });
		expect(dialog.textContent).toContain('the 2 passages in it');
		await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

		await user.clear(filter);
		await user.type(filter, 'psalms');
		expect(screen.getByRole('heading', { level: 2, name: 'Psalms' })).toBeTruthy();
		expect(screen.getByText('Nothing in this collection yet.')).toBeTruthy();
		expect(screen.queryByText(/Nothing matches/)).toBeNull();
	});

	it('shows a live word and part count in the passage editor while text is non-empty', async () => {
		const user = userEvent.setup();
		open('/new');

		const field = await screen.findByRole('textbox', { name: 'Text' });
		expect(screen.queryByText(/words? · \d+ parts?/)).toBeNull();

		await user.type(field, 'Jesus wept.');
		expect(screen.getByText('2 words · 1 part')).toBeTruthy();

		await user.type(field, '\n\nJohn ran.');
		expect(screen.getByText('4 words · 2 parts')).toBeTruthy();

		await user.clear(field);
		expect(screen.queryByText(/words? · \d+ parts?/)).toBeNull();
	});

	it('saves a passage on Mod+S when valid, and swallows Mod+S when empty', async () => {
		const user = userEvent.setup();
		open('/new');

		const title = await screen.findByRole('textbox', { name: 'Title' });
		const text = screen.getByRole('textbox', { name: 'Text' });

		// Empty text: Mod+S is swallowed (defaultPrevented) and does not save.
		const emptyEvent = new KeyboardEvent('keydown', {
			key: 's',
			ctrlKey: true,
			cancelable: true,
			bubbles: true,
		});
		window.dispatchEvent(emptyEvent);
		expect(emptyEvent.defaultPrevented).toBe(true);
		expect(await db.notes.count()).toBe(0);

		await user.type(title, 'Shortcut');
		await user.type(text, 'Jesus wept.');
		await user.keyboard('{Control>}s{/Control}');

		expect(await screen.findByRole('heading', { name: 'Shortcut' })).toBeTruthy();
		expect(await db.notes.count()).toBe(1);
	});

	it('returns to the previous screen on Cancel in /new when history exists, or /library otherwise', async () => {
		const user = userEvent.setup();
		const router = open('/settings');
		expect(await screen.findByRole('heading', { name: 'Settings' })).toBeTruthy();

		await router.navigate({ to: '/new', search: {} });
		expect(await screen.findByRole('heading', { name: 'New passage' })).toBeTruthy();
		await user.click(screen.getByRole('button', { name: 'Cancel' }));
		expect(await screen.findByRole('heading', { name: 'Settings' })).toBeTruthy();
	});

	it('falls back to /library on Cancel in /new when opened directly', async () => {
		const user = userEvent.setup();
		open('/new');
		expect(await screen.findByRole('heading', { name: 'New passage' })).toBeTruthy();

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

const Keyboard = ({ escape, mod }: { escape: () => void; mod: () => void }) => {
	useCommand({
		id: 'escape',
		label: 'Leave',
		group: 'Test',
		chord: parseChord('Escape'),
		enabled: true,
		run: escape,
	});
	useCommand({
		id: 'mod-j',
		label: 'Jump',
		group: 'Test',
		chord: parseChord('Mod+J'),
		enabled: true,
		run: mod,
	});
	useShortcuts();
	return null;
};

const Asked = ({ onCancel, children }: { onCancel: () => void; children?: ReactNode }) => (
	<ConfirmDialog
		title="Delete it?"
		confirmLabel="Delete"
		tone="danger"
		onConfirm={() => undefined}
		onCancel={onCancel}
	>
		{children ?? 'It goes for good.'}
	</ConfirmDialog>
);

describe('a question asked over everything', () => {
	it('opens with Cancel focused, and Escape is Cancel without reaching a chord', async () => {
		const onCancel = vi.fn();
		const escape = vi.fn();
		const mod = vi.fn();
		const user = userEvent.setup();
		render(
			<CommandsProvider>
				<Keyboard escape={escape} mod={mod} />
				<Asked onCancel={onCancel} />
			</CommandsProvider>
		);
		expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));

		await user.keyboard('{Escape}');
		await user.keyboard('{Control>}j{/Control}');

		expect(onCancel).toHaveBeenCalledOnce();
		expect(escape).not.toHaveBeenCalled();
		expect(mod).not.toHaveBeenCalled();
	});

	it('gives the chords back once it is gone', async () => {
		const mod = vi.fn();
		const user = userEvent.setup();
		const { rerender } = render(
			<CommandsProvider>
				<Keyboard escape={vi.fn()} mod={mod} />
				<Asked onCancel={vi.fn()} />
			</CommandsProvider>
		);
		rerender(
			<CommandsProvider>
				<Keyboard escape={vi.fn()} mod={mod} />
			</CommandsProvider>
		);

		await user.keyboard('{Control>}j{/Control}');

		expect(mod).toHaveBeenCalledOnce();
	});

	it('keeps Tab and Shift+Tab between its buttons, with Cancel before Confirm', async () => {
		const user = userEvent.setup();
		render(<Asked onCancel={vi.fn()} />);
		const close = screen.getByRole('button', { name: 'Close' });
		const cancel = screen.getByRole('button', { name: 'Cancel' });
		const answer = screen.getByRole('button', { name: 'Delete' });
		const actions = [...document.querySelectorAll('.modal-actions button')];
		expect(actions).toEqual([cancel, answer]);
		expect(answer.classList.contains('modal-confirm')).toBe(true);

		await user.tab();
		expect(document.activeElement).toBe(answer);
		await user.tab();
		expect(document.activeElement).toBe(close);
		await user.tab();
		expect(document.activeElement).toBe(cancel);
		await user.tab({ shift: true });
		expect(document.activeElement).toBe(close);
		await user.tab({ shift: true });
		expect(document.activeElement).toBe(answer);
		await user.tab({ shift: true });
		expect(document.activeElement).toBe(cancel);
	});

	it('cancels on a backdrop press and on the close button', async () => {
		const onCancel = vi.fn();
		const user = userEvent.setup();
		render(<Asked onCancel={onCancel} />);

		await user.click(document.querySelector('.modal-backdrop') as HTMLElement);
		await user.click(screen.getByRole('button', { name: 'Close' }));

		expect(onCancel).toHaveBeenCalledTimes(2);
	});

	it('gives the focus to the element it was told to as it goes', () => {
		const opener = document.createElement('button');
		const named = document.createElement('button');
		document.body.append(opener, named);
		opener.focus();
		const Holder = ({ open }: { open: boolean }) => {
			const to = useRef<HTMLElement>(named);
			return open ? (
				<ConfirmDialog
					title="Delete it?"
					confirmLabel="Delete"
					tone="danger"
					onConfirm={() => undefined}
					onCancel={() => undefined}
					returnFocus={to}
				>
					It goes for good.
				</ConfirmDialog>
			) : null;
		};
		const { rerender } = render(<Holder open />);
		expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));

		rerender(<Holder open={false} />);

		expect(document.activeElement).toBe(named);
		opener.remove();
		named.remove();
	});
});

describe('a name asked for over everything', () => {
	const Naming = ({ onCancel }: { onCancel: () => void }) => (
		<NameDialog
			title="Rename"
			text="A new name."
			label="Name"
			confirmLabel="Rename"
			initial="Sonnets"
			onConfirm={() => undefined}
			onCancel={onCancel}
		/>
	);

	it('opens with the name selected, and Escape in it is Cancel', async () => {
		const onCancel = vi.fn();
		const user = userEvent.setup();
		render(<Naming onCancel={onCancel} />);
		const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Name' });
		expect([field.selectionStart, field.selectionEnd]).toEqual([0, 'Sonnets'.length]);

		field.focus();
		await user.keyboard('{Escape}');

		expect(onCancel).toHaveBeenCalledOnce();
	});

	it('gives the focus back to what had it as it goes', () => {
		const opener = document.createElement('button');
		document.body.append(opener);
		opener.focus();
		const { unmount } = render(<Naming onCancel={vi.fn()} />);

		unmount();

		expect(document.activeElement).toBe(opener);
		opener.remove();
	});

	it('shows a visible label, orders Cancel before Confirm, and cancels on backdrop or close', async () => {
		const onCancel = vi.fn();
		const user = userEvent.setup();
		render(<Naming onCancel={onCancel} />);

		const field = screen.getByLabelText<HTMLInputElement>('Name');
		const label = document.querySelector(`label[for="${field.id}"]`);
		expect(label?.textContent).toBe('Name');

		const cancel = screen.getByRole('button', { name: 'Cancel' });
		const confirm = screen.getByRole('button', { name: 'Rename' });
		expect([...document.querySelectorAll('.modal-actions button')]).toEqual([cancel, confirm]);
		expect(confirm.classList.contains('modal-confirm')).toBe(true);

		await user.click(document.querySelector('.modal-backdrop') as HTMLElement);
		await user.click(screen.getByRole('button', { name: 'Close' }));
		expect(onCancel).toHaveBeenCalledTimes(2);
	});
});

describe('commands under StrictMode', () => {
	it('are each registered once, and a dialog’s hold is let go as it closes', async () => {
		const mod = vi.fn();
		const user = userEvent.setup();
		const Listed = () => <output>{useCommands().length}</output>;
		const tree = (open: boolean) => (
			<StrictMode>
				<CommandsProvider>
					<Keyboard escape={vi.fn()} mod={mod} />
					<Listed />
					{open && <Asked onCancel={vi.fn()} />}
				</CommandsProvider>
			</StrictMode>
		);
		const { rerender } = render(tree(true));
		expect(screen.getByRole('status').textContent).toBe('2');

		await user.keyboard('{Control>}j{/Control}');
		expect(mod).not.toHaveBeenCalled();

		rerender(tree(false));
		await user.keyboard('{Control>}j{/Control}');

		expect(mod).toHaveBeenCalledOnce();
		expect(screen.getByRole('status').textContent).toBe('2');
	});
});
