import type { SchedulerStatus } from '@skysa/client';
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from '@tanstack/react-router';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CommandsProvider } from '../src/commands/context.js';
import { NavBar } from '../src/components/shell/NavBar.js';
import { createAppRouter } from '../src/router.js';
import { db } from '../src/store/db.js';
import { createPassage, rowFor } from '../src/store/passages.js';
import { allStyles } from './support/styles.js';

/**
 * What the shell adds around the screens: the command palette, the reminder
 * to back up, and asking the browser to keep the library.
 */

const open = (path: string) => {
	const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
	render(<RouterProvider router={router} />);
	return router;
};

afterEach(() => {
	vi.restoreAllMocks();
	Reflect.deleteProperty(navigator, 'storage');
});

describe('the command palette', () => {
	it('opens with Mod+K, and goes where it is asked', async () => {
		const user = userEvent.setup();
		open('/');
		await screen.findByRole('heading', { name: 'Today' });

		await user.keyboard('{Control>}k{/Control}');
		const field = await screen.findByRole('combobox', { name: 'Search commands' });
		expect(screen.getByRole('option', { name: /Show all commands/ }).textContent).toContain(
			'Ctrl+K'
		);
		await user.type(field, 'library');
		await user.keyboard('{Enter}');

		expect(await screen.findByRole('heading', { name: 'Library' })).toBeTruthy();
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('opens from its button, for somebody who does not know the keys', async () => {
		const user = userEvent.setup();
		open('/');
		const button = await screen.findByRole('button', { name: /^Commands/ });
		expect(button.hasAttribute('aria-label')).toBe(false);
		expect(button.querySelector('kbd')?.textContent).toBeTruthy();
		await user.click(button);
		expect(await screen.findByRole('combobox', { name: 'Search commands' })).toBeTruthy();
	});

	it('keeps the palette button exposed on mobile viewports', () => {
		const css = allStyles();
		expect(css).toMatch(/\.nav-search > span,\s*\.nav-key\s*\{[^}]*clip-path: inset\(50%\)/);
		expect(css).not.toMatch(/\.nav-search > span\s*\{\s*display:\s*none;/);
		expect(css).not.toMatch(/\.nav-brand,\s*\.nav-search\s*\{\s*display:\s*none;/);
	});

	it('offers what can be done with the passage open', async () => {
		const passage = await createPassage(db, {
			title: 'Jesus wept',
			reference: '',
			collection: '',
			text: 'Jesus wept.\n',
		});
		const user = userEvent.setup();
		const router = open(`/passage/${passage.id}`);
		await screen.findByRole('heading', { name: 'Jesus wept' });

		await user.keyboard('{Control>}k{/Control}');
		await user.type(await screen.findByRole('combobox'), 'practice this');
		await user.keyboard('{Enter}');

		await waitFor(() => {
			expect(router.state.location.pathname).toBe(`/practice/${passage.id}`);
		});
	});
});

describe('the reminder to back up', () => {
	it('shows on Today a week after the first passage, and is put off', async () => {
		await db.notes.put(
			rowFor({
				connectionId: 'local',
				id: 'a',
				path: 'a.md',
				source: '---\ntitle: Jesus wept\n---\n\nJesus wept.\n',
				createdAt: Date.now() - 8 * 86_400_000,
				updatedAt: Date.now() - 8 * 86_400_000,
			})
		);
		const user = userEvent.setup();
		open('/');

		const reminder = await screen.findByRole('complementary', { name: 'Backup' });
		expect(reminder.textContent).toContain('kept only in this browser');
		await user.click(screen.getByRole('button', { name: 'Not now' }));
		await waitFor(() => {
			expect(screen.queryByRole('complementary', { name: 'Backup' })).toBeNull();
		});
	});

	it('emits a success toast when exporting from the backup reminder and from commands', async () => {
		await db.notes.put(
			rowFor({
				connectionId: 'local',
				id: 'a',
				path: 'a.md',
				source: '---\ntitle: Jesus wept\n---\n\nJesus wept.\n',
				createdAt: Date.now() - 8 * 86_400_000,
				updatedAt: Date.now() - 8 * 86_400_000,
			})
		);
		vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:backup');
		vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
		vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
		const user = userEvent.setup();
		open('/');

		await user.click(await screen.findByRole('button', { name: 'Export a backup' }));
		const fromReminder = (
			await screen.findByText(/^Saved as memoriam-\d{4}-\d{2}-\d{2}\.zip\.$/)
		).closest<HTMLElement>('[role="status"]');
		expect(fromReminder?.dataset.toastTone).toBe('success');

		await user.click(screen.getByRole('button', { name: 'Dismiss' }));

		await user.keyboard('{Control>}k{/Control}');
		await user.type(await screen.findByRole('combobox'), 'export a backup');
		await user.keyboard('{Enter}');
		const fromCommand = (
			await screen.findByText(/^Saved as memoriam-\d{4}-\d{2}-\d{2}\.zip\.$/)
		).closest<HTMLElement>('[role="status"]');
		expect(fromCommand?.dataset.toastTone).toBe('success');
	});
});

describe('the layout', () => {
	it('draws the celebration and the toasts in one column over the screens, not in them', async () => {
		open('/');
		await screen.findByRole('navigation');
		const column = document.querySelector('.overlays');

		expect(column?.querySelector('.toast-stack')).not.toBeNull();
		expect(column?.querySelector('.celebration-region')).not.toBeNull();
		expect(document.querySelector('.app .celebration-region')).toBeNull();
	});
});

describe('keeping the library', () => {
	it('says when the browser may clear it, and asks again on request', async () => {
		const persist = vi.fn(() => Promise.resolve(false));
		Object.defineProperty(navigator, 'storage', {
			configurable: true,
			value: { persist, persisted: () => Promise.resolve(false) },
		});
		const user = userEvent.setup();
		open('/settings');

		await user.click(await screen.findByRole('button', { name: 'Ask the browser to keep it' }));
		expect(await screen.findByText(/has not agreed yet/)).toBeTruthy();
		expect(persist).toHaveBeenCalledOnce();
	});

	it('says when the browser has agreed', async () => {
		Object.defineProperty(navigator, 'storage', {
			configurable: true,
			value: { persist: vi.fn(), persisted: () => Promise.resolve(true) },
		});
		open('/settings');
		expect(await screen.findByText(/has agreed to keep your library/)).toBeTruthy();
	});
});

describe('the navigation bar sync indicator', () => {
	const IDLE: SchedulerStatus = { phase: 'idle', conflicts: [] };

	const createScheduler = (initial: Partial<SchedulerStatus> = {}) => {
		const current = new Map<'status', SchedulerStatus>([['status', { ...IDLE, ...initial }]]);
		const listeners = new Set<(status: SchedulerStatus) => void>();
		return {
			status: () => current.get('status') ?? IDLE,
			subscribe: (listener: (status: SchedulerStatus) => void) => {
				listeners.add(listener);
				return () => {
					listeners.delete(listener);
				};
			},
			say: (next: Partial<SchedulerStatus>) => {
				const status = { ...IDLE, ...next };
				current.set('status', status);
				listeners.forEach((listener) => {
					listener(status);
				});
			},
		};
	};

	const renderNav = (scheduler: ReturnType<typeof createScheduler>) => {
		const rootRoute = createRootRoute({
			component: () => (
				<CommandsProvider>
					<NavBar scheduler={scheduler} />
				</CommandsProvider>
			),
		});
		const router = createRouter({
			routeTree: rootRoute,
			history: createMemoryHistory({ initialEntries: ['/'] }),
		});
		render(<RouterProvider router={router} />);
	};

	it('shows an attention dot on Settings when sync needs attention or reconnecting', async () => {
		const scheduler = createScheduler({ phase: 'idle' });
		renderNav(scheduler);

		expect(await screen.findByRole('link', { name: 'Settings' })).toBeTruthy();
		expect(screen.queryByRole('img', { name: 'Sync needs attention' })).toBeNull();

		act(() => {
			scheduler.say({ phase: 'attention', error: 'quota' });
		});
		expect(screen.getByRole('img', { name: 'Sync needs attention' })).toBeTruthy();

		act(() => {
			scheduler.say({ phase: 'attention', refusal: 'reauthorize_required' });
		});
		expect(screen.getByRole('img', { name: 'Sync needs attention' })).toBeTruthy();

		act(() => {
			scheduler.say({ phase: 'idle' });
		});
		expect(screen.queryByRole('img', { name: 'Sync needs attention' })).toBeNull();
	});
});
