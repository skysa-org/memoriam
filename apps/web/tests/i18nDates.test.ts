import { describe, expect, it } from 'vitest';

import { formatDay, formatMoment, weekdayName } from '../src/i18n/dates.js';
import { LOCALE } from '../src/i18n/t.js';

const DAY = '2026-10-13';
const AT = new Date(2026, 9, 13, 14, 32).getTime();
const LATER_THAT_DAY = new Date(2026, 9, 13, 21, 5).getTime();
const THE_DAY_AFTER = new Date(2026, 9, 14, 9, 0).getTime();

const CLOCK = String.raw`(?:14:32|2:32\sPM)`;
const MEDIUM = String.raw`(?:13 Oct 2026|Oct 13, 2026)`;

const whole = (pattern: string): RegExp => new RegExp(`^${pattern}$`, 'u');

describe('days and times in English, for 13 October 2026 at 14:32 local time', () => {
	it('is English the dates are written in', () => {
		expect(LOCALE).toBe('en');
	});

	it('names a weekday by number as "Thursday" for 4, counting from Sunday', () => {
		expect(weekdayName(4)).toBe('Thursday');
		expect(weekdayName(0)).toBe('Sunday');
	});

	it('gives the long weekday name of a day, "Tuesday" for 13 October 2026', () => {
		expect(formatDay(DAY, 'weekday')).toBe('Tuesday');
	});

	it('gives a medium day as day, short month and year, like "13 Oct 2026"', () => {
		expect(formatDay(DAY, 'medium')).toMatch(whole(MEDIUM));
	});

	it('gives a short day as short weekday, day and short month, like "Tue 13 Oct"', () => {
		expect(formatDay(DAY, 'short')).toMatch(whole(String.raw`(?:Tue 13 Oct|Tue, Oct 13)`));
	});

	it('gives a moment before today as the day with the time, like "13 Oct 2026, 14:32"', () => {
		expect(formatMoment(AT, THE_DAY_AFTER)).toMatch(whole(`${MEDIUM},\\s${CLOCK}`));
	});

	it('gives a moment today as the time alone, like "14:32"', () => {
		expect(formatMoment(AT, LATER_THAT_DAY)).toMatch(whole(CLOCK));
	});
});
