import type { DayActivity, Kept } from '@memoriam/core';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { Heatmap } from '../src/components/Heatmap.js';

/** Each day of the practice heat map, read without a pointer (docs/ARCHITECTURE.md#heat-map-days). */

const TODAY = '2026-12-01';

const typed = (words: number): DayActivity => ({
	words,
	passes: 1,
	reviews: 0,
	started: 0,
	ms: 60_000,
});

const KEPT = new Map<string, Kept>([
	['2026-11-29', 'freeze'],
	['2026-11-28', 'repair'],
	['2026-11-27', 'rest'],
]);

const show = () => {
	const rendered = render(
		<Heatmap days={new Map([['2026-11-30', typed(40)]])} today={TODAY} kept={KEPT} weeks={2} />
	);
	return {
		user: userEvent.setup(),
		focused: () => document.activeElement?.getAttribute('aria-label'),
		written: () => rendered.container.querySelector('.heatmap-shown')?.textContent,
	};
};

describe('the practice heat map', () => {
	it('is a named group whose days are buttons named with their sentence', () => {
		show();
		const map = screen.getByRole('group', {
			name: 'Practice over the last 2 weeks: 1 day practiced.',
		});
		expect([...map.children].map((day) => day.getAttribute('aria-label')).slice(-5)).toEqual([
			'Fri, Nov 27: rest day',
			'Sat, Nov 28: mended by a long day after',
			'Sun, Nov 29: kept by a freeze',
			'Mon, Nov 30: 40 words typed',
			'Tue, Dec 1: 0 words typed',
		]);
		expect(screen.getAllByRole('button')).toHaveLength(map.children.length);
	});

	it('is one Tab stop, on today at first and then on the day last read', async () => {
		const { user, focused } = show();
		await user.tab();
		expect(focused()).toBe('Tue, Dec 1: 0 words typed');
		await user.keyboard('{ArrowUp}');
		await user.tab();
		expect(document.activeElement).toBe(document.body);
		await user.tab();
		expect(focused()).toBe('Mon, Nov 30: 40 words typed');
	});

	it('moves by a day, by a week and to either end, and no further', async () => {
		const { user, focused } = show();
		await user.tab();
		await user.keyboard('{ArrowUp}{ArrowUp}');
		expect(focused()).toBe('Sun, Nov 29: kept by a freeze');
		await user.keyboard('{ArrowDown}{ArrowLeft}');
		expect(focused()).toBe('Mon, Nov 23: 0 words typed');
		await user.keyboard('{ArrowUp}{ArrowLeft}');
		expect(focused()).toBe('Mon, Nov 23: 0 words typed');
		await user.keyboard('{ArrowRight}');
		expect(focused()).toBe('Mon, Nov 30: 40 words typed');
		await user.keyboard('{Home}');
		expect(focused()).toBe('Mon, Nov 23: 0 words typed');
		await user.keyboard('{End}{ArrowDown}');
		expect(focused()).toBe('Tue, Dec 1: 0 words typed');
	});

	it('leaves the browser its own shortcuts', async () => {
		const { user, focused } = show();
		await user.tab();
		await user.keyboard('{Alt>}{ArrowLeft}{/Alt}');
		expect(focused()).toBe('Tue, Dec 1: 0 words typed');
	});

	it('writes the day focused or pressed under the map', async () => {
		const { user, written } = show();
		expect(written()).toBe('');
		await user.tab();
		await user.keyboard('{ArrowUp}{ArrowUp}');
		expect(written()).toBe('Sun, Nov 29: kept by a freeze');
		await user.click(screen.getByRole('button', { name: 'Mon, Nov 30: 40 words typed' }));
		expect(written()).toBe('Mon, Nov 30: 40 words typed');
	});
});
