import { activityPath, addDays, chunkPassage, localDay, readActivity } from '@memoriam/core';
import { ROOT } from '@skysa/storage';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { createAppRouter } from '../src/router.js';
import { db } from '../src/store/db.js';
import { createPassage, rowFor } from '../src/store/passages.js';
import { readSettings, saveSetting } from '../src/store/settings.js';

/** The streak, the Progress screen, and badges, through the app's own router. */

const open = (path: string) => {
	const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
	render(<RouterProvider router={router} />);
	return router;
};

const today = () => localDay(new Date());
const year = () => Number(today().slice(0, 4));
const TEXT = 'Jesus wept.\n';
const KEY = chunkPassage(TEXT, 1)?.chunks[0]?.key ?? '';

/** Days practised on another device, by how many days before today. */
const practised = (...before: readonly number[]) =>
	db.notes.put(
		rowFor({
			connectionId: 'local',
			id: `activity-${String(year())}`,
			path: activityPath(year()),
			source: `---\ndays:\n${before
				.map(
					(back) =>
						`  ${addDays(today(), -back)}~other: { words: 30, passes: 2, reviews: 0, started: 0, ms: 60000 }\n`
				)
				.join('')}---\n`,
			createdAt: 0,
			updatedAt: 0,
		})
	);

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

const badgesRecorded = async () => {
	const file = await db.notes.get(['local', `activity-${String(year())}`]);
	return readActivity(file?.source ?? '').badges;
};

describe('the streak on Today', () => {
	it('counts the days in a row', async () => {
		await add();
		await practised(2, 1);
		open('/');
		expect(await screen.findByText('2-day streak')).toBeTruthy();
	});

	it('offers a way to keep it after a day missed, and never scolds', async () => {
		await add();
		await practised(3, 2);
		open('/');
		expect(
			await screen.findByText(/^Your streak can carry on: type 60 words by the end of/)
		).toBeTruthy();
	});
});

describe('Progress', () => {
	it('shows the streak, the days practised, and the badges to earn', async () => {
		const user = userEvent.setup();
		await practised(2, 1, 0);
		open('/');
		await user.click(await screen.findByRole('link', { name: 'Progress' }));
		expect(await screen.findByText('3 days in a row')).toBeTruthy();
		const heatmap = screen.getByRole('group', {
			name: 'Practice over the last 26 weeks: 3 days practised.',
		});
		// Each day says how much by an attribute, which the stylesheet colours.
		const practisedDays = [...heatmap.querySelectorAll<HTMLElement>('.heatmap-cell')].filter(
			(cell) => cell.dataset.level !== '0'
		);
		expect(practisedDays).toHaveLength(3);
		// Clicking a day cell shows its date and count in the live caption.
		await user.click(practisedDays[0] as HTMLElement);
		expect(document.querySelector('.heatmap-detail')?.textContent).toContain('30 words typed');
		expect(screen.getByText('First passage learnt')).toBeTruthy();
		expect(screen.getAllByText('Not yet earned').length).toBeGreaterThan(0);
	});

	it('marks a day the streak kept without practice', async () => {
		// A week in a row earns a freeze, which the day missed after it spends.
		const user = userEvent.setup();
		await practised(9, 8, 7, 6, 5, 4, 3, 1);
		open('/');
		await user.click(await screen.findByRole('link', { name: 'Progress' }));
		const heatmap = await screen.findByRole('group', {
			name: /^Practice over the last 26 weeks/,
		});
		const kept = [...heatmap.querySelectorAll<HTMLElement>('.heatmap-cell[data-kept]')];
		expect(kept.map((cell) => cell.dataset.kept)).toEqual(['freeze']);
		expect(kept[0]?.dataset.level).toBe('0');
	});

	it('links each passage row as a whole, including its mastery bar', async () => {
		await add(`{ level: 5, due: ${addDays(today(), 30)}, learnt: ${today()} }`);
		open('/stats');
		const row = await screen.findByRole('link', { name: /Jesus wept/ });
		expect(row.textContent).toContain('100% learnt');
		expect(row.querySelector('.mastery')).not.toBeNull();
	});

	it('shows a Started indicator in the library for a practised passage at 0% mastery', async () => {
		await add('{ level: 1 }');
		open('/library');
		await screen.findByText('Started');
		const row = screen.getByRole('link', { name: /Jesus wept/ });
		expect(row.textContent).toContain('Started');
	});
});

describe('badges', () => {
	it('are written down as they are earned, and said so briefly', async () => {
		await add(`{ level: 5, due: ${addDays(today(), 30)}, learnt: ${today()} }`);
		open('/');
		expect(await screen.findByText('New badge: First passage learnt')).toBeTruthy();
		await waitFor(async () => {
			expect((await badgesRecorded()).get('first-learnt')).toBe(today());
		});
	});

	it('are earned by a run through a whole passage without a miss', async () => {
		const user = userEvent.setup();
		const passage = await add(`{ level: 5, due: ${addDays(today(), 30)} }`);
		open(`/practice/${passage.id}`);
		await user.click(await screen.findByRole('button', { name: 'Run through it' }));
		await user.click(await screen.findByRole('button', { name: 'Start' }));
		expect(screen.getByText('Running through')).toBeTruthy();
		await user.keyboard('jw');
		await screen.findByText('You recalled 2 of 2 words.');
		await user.keyboard('{Enter}');
		expect(await screen.findByText(/^Word perfect: you ran through/)).toBeTruthy();
		await waitFor(async () => {
			expect((await badgesRecorded()).get('clean-run')).toBe(today());
		});
	});
});

describe('the passage’s page', () => {
	it('marks the words most often missed, and lets tap or focus inspect them', async () => {
		const user = userEvent.setup();
		const passage = await add('{ level: 2, misses: "0,3" }');
		open(`/passage/${passage.id}`);
		const marked = await screen.findByRole('button', { name: '“wept”: missed 3 times' });
		expect(marked.textContent).toBe('wept');
		expect(marked.getAttribute('title')).toBe('Missed 3 times');
		expect(marked.dataset.heat).toBe('2');
		// The line still reads as it is written.
		expect(marked.closest('.passage-line')?.textContent).toBe('Jesus wept.');

		await user.click(marked);
		expect(screen.getByText('“wept”: missed 3 times')).toBeTruthy();
	});
});

describe('the rest day', () => {
	it('is kept with the other settings', async () => {
		const user = userEvent.setup();
		open('/settings');
		await user.selectOptions(await screen.findByLabelText('Rest day'), 'Sunday');
		await waitFor(async () => {
			expect((await readSettings(db)).restDay).toBe(0);
		});
		await user.selectOptions(screen.getByLabelText('Rest day'), 'None');
		await waitFor(async () => {
			expect((await readSettings(db)).restDay).toBeUndefined();
		});
	});
});

/**
 * Markup and words of the streak and the badges. Quiet mode has none of them,
 * on any screen, so a surface added later fails here until it is hidden too.
 */
const SURFACES = [
	'.today-streak',
	'#stats-streak',
	'#stats-badges',
	'.badge',
	'.celebration',
	'[data-kept]',
] as const;

const ICONS = [
	['flame', 'M12 21a6 6 0 0 0 6-6'],
	['badge', 'M12 15a6 6 0 1 0 0-12'],
	['freeze', 'M12 3v18'],
] as const;

const expectQuiet = () => {
	expect(SURFACES.filter((selector) => document.querySelector(selector) !== null)).toEqual([]);
	expect(
		ICONS.flatMap(([name, start]) =>
			[...document.querySelectorAll('path')].some((path) =>
				path.getAttribute('d')?.startsWith(start)
			)
				? [name]
				: []
		)
	).toEqual([]);
	expect(
		[/streak/i, /freeze/i, /badge/i, /word perfect/i].flatMap((phrase) =>
			screen.queryAllByText(phrase)
		)
	).toEqual([]);
	expect(
		[...document.querySelectorAll('[title]')].flatMap((el) => {
			const title = el.getAttribute('title') ?? '';
			return /streak|freeze|badge|kept by|mended|rest day/i.test(title) ? [title] : [];
		})
	).toEqual([]);
};

describe('quiet mode', () => {
	it('is off until it is turned on, and stays on', async () => {
		const user = userEvent.setup();
		open('/settings');
		const box = await screen.findByLabelText<HTMLInputElement>('Quiet mode');
		expect(box.checked).toBe(false);
		expect((await readSettings(db)).quiet).toBe(false);
		await user.click(box);
		await waitFor(async () => {
			expect((await readSettings(db)).quiet).toBe(true);
			expect(screen.getByLabelText<HTMLInputElement>('Quiet mode').checked).toBe(true);
		});
	});

	it('hides the streak and its freezes, and shows them again once it is off', async () => {
		const user = userEvent.setup();
		await saveSetting(db, 'quiet', true);
		await add();
		await practised(6, 5, 4, 3, 2, 1, 0);
		open('/');
		await screen.findByRole('heading', { name: 'Today' });
		expectQuiet();
		await user.click(screen.getByRole('link', { name: 'Settings' }));
		await user.click(await screen.findByLabelText('Quiet mode'));
		await waitFor(async () => {
			expect((await readSettings(db)).quiet).toBe(false);
		});
		await user.click(screen.getByRole('link', { name: 'Today' }));
		expect(await screen.findByText('7-day streak')).toBeTruthy();
		expect(screen.getByText('1 freeze held')).toBeTruthy();
	});

	it('hides the offer to carry a streak on, which is still there when it is off', async () => {
		const user = userEvent.setup();
		await saveSetting(db, 'quiet', true);
		await add();
		await practised(3, 2);
		open('/');
		await screen.findByRole('heading', { name: 'Today' });
		expectQuiet();
		await user.click(screen.getByRole('link', { name: 'Settings' }));
		await user.click(await screen.findByLabelText('Quiet mode'));
		await user.click(screen.getByRole('link', { name: 'Today' }));
		expect(
			await screen.findByText(/^Your streak can carry on: type 60 words by the end of/)
		).toBeTruthy();
	});

	it('hides the streak, the badges and a kept day, and leaves mastery and practice', async () => {
		const user = userEvent.setup();
		await saveSetting(db, 'quiet', true);
		await add(`{ level: 5, due: ${addDays(today(), 30)}, learnt: ${today()} }`);
		await practised(9, 8, 7, 6, 5, 4, 3, 1);
		open('/');
		await screen.findByRole('heading', { name: 'Today' });
		await waitFor(async () => {
			expect((await badgesRecorded()).get('first-learnt')).toBe(today());
		});
		expectQuiet();
		await user.click(screen.getByRole('link', { name: 'Progress' }));
		await screen.findByRole('heading', { name: 'Practice' });
		expectQuiet();
		expect(screen.getByText('100% learnt')).toBeTruthy();
		expect(screen.getByText('Recall now: about 100%')).toBeTruthy();
		const heatmap = screen.getByRole('group', { name: /^Practice over the last 26 weeks/ });
		const practisedDays = [...heatmap.querySelectorAll<HTMLElement>('.heatmap-cell')].filter(
			(cell) => cell.dataset.level !== '0'
		);
		expect(practisedDays.length).toBeGreaterThan(0);
		await user.click(screen.getByRole('link', { name: 'Library' }));
		await screen.findByRole('heading', { name: 'Library' });
		expect(await screen.findByText('100% learnt')).toBeTruthy();
		expectQuiet();
		await user.click(screen.getByRole('link', { name: /Jesus wept/ }));
		await screen.findByRole('heading', { name: 'Jesus wept' });
		expect(await screen.findByText('Recall now: about 100%')).toBeTruthy();
		expectQuiet();
	});

	it('still records a word-perfect run, without saying so', async () => {
		const user = userEvent.setup();
		await saveSetting(db, 'quiet', true);
		const passage = await add(`{ level: 5, due: ${addDays(today(), 30)} }`);
		open(`/practice/${passage.id}`);
		await user.click(await screen.findByRole('button', { name: 'Run through it' }));
		await user.click(await screen.findByRole('button', { name: 'Start' }));
		await user.keyboard('jw');
		await screen.findByText('You recalled 2 of 2 words.');
		await user.keyboard('{Enter}');
		expect(
			await screen.findByText(
				'Every part of this passage is learnt. Each comes up for review when it is due.'
			)
		).toBeTruthy();
		expectQuiet();
		await waitFor(async () => {
			expect((await badgesRecorded()).get('clean-run')).toBe(today());
		});
		expectQuiet();
	});
});
