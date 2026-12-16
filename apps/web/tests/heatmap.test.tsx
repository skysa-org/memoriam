import type { DayActivity, Kept } from '@memoriam/core';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Heatmap } from '../src/components/Heatmap.js';
import { formatDay } from '../src/i18n/dates.js';
import { t } from '../src/i18n/t.js';

/**
 * Each day of the practice heat map can be read from the keyboard
 * (docs/ARCHITECTURE.md §6). The name is the sentence the tooltip already says.
 */

const TODAY = '2026-12-01';

const activity = (words: number): DayActivity => ({
	words,
	passes: 1,
	reviews: 0,
	started: 0,
	ms: 60_000,
});

const keptOn = (day: string, kept: Kept): [string, Kept] => [day, kept];

const KEPT = {
	freeze: 'stats.heat.freeze',
	repair: 'stats.heat.repair',
	rest: 'stats.heat.rest',
} as const;

/** The sentence `titleOf` builds: the date, then the words or how the streak was kept. */
const nameOf = (day: string, words: number, kept?: keyof typeof KEPT): string => {
	const date = formatDay(day, 'short');
	if (kept !== undefined && words === 0) return t(KEPT[kept], { date });
	return t('stats.heat.day', { date, count: words });
};

describe('the practice heat map', () => {
	it('lets a keyboard read a practised day, a freeze, a repair and a rest day', async () => {
		const user = userEvent.setup();
		render(
			<Heatmap
				days={new Map([['2026-11-30', activity(40)]])}
				today={TODAY}
				kept={
					new Map([
						keptOn('2026-11-29', 'freeze'),
						keptOn('2026-11-28', 'repair'),
						keptOn('2026-11-27', 'rest'),
					])
				}
				weeks={2}
			/>
		);

		const map = screen.getByRole('group', {
			name: 'Practice over the last 2 weeks: 1 day practised.',
		});
		const practised = screen.getByRole('button', { name: nameOf('2026-11-30', 40) });
		const freeze = screen.getByRole('button', { name: nameOf('2026-11-29', 0, 'freeze') });
		const repair = screen.getByRole('button', { name: nameOf('2026-11-28', 0, 'repair') });
		const rest = screen.getByRole('button', { name: nameOf('2026-11-27', 0, 'rest') });

		for (const day of [practised, freeze, repair, rest]) {
			expect(map.contains(day)).toBe(true);
			expect(day.tabIndex).toBe(0);
			expect(day.getAttribute('title')).toBe(day.getAttribute('aria-label'));
		}

		await user.tab();
		expect(document.activeElement).toBe(screen.getAllByRole('button')[0]);
		rest.focus();
		expect(document.activeElement).toBe(rest);
	});
});
