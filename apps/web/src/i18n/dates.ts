import { LOCALE } from './t.js';

// docs/ARCHITECTURE.md#dates-shown
const FORMATS = {
	weekday: new Intl.DateTimeFormat(LOCALE, { weekday: 'long' }),
	medium: new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium' }),
	long: new Intl.DateTimeFormat(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' }),
	initial: new Intl.DateTimeFormat(LOCALE, { weekday: 'narrow' }),
	short: new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' }),
} as const;

const MOMENT = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
const CLOCK = new Intl.DateTimeFormat(LOCALE, { timeStyle: 'short' });

const noonOf = (day: string): Date => {
	const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
	return new Date(year, month - 1, date, 12);
};

export const formatDay = (day: string, style: keyof typeof FORMATS): string =>
	FORMATS[style].format(noonOf(day));

/** A day of the week by number, 0 for Sunday, as the language names it. */
export const weekdayName = (weekday: number): string =>
	FORMATS.weekday.format(new Date(1970, 0, 4 + weekday, 12));

/** A moment, as the clock showed it: the time alone today, and the day with it before. */
export const formatMoment = (at: number, now: number = Date.now()): string =>
	new Date(at).toDateString() === new Date(now).toDateString()
		? CLOCK.format(at)
		: MOMENT.format(at);
