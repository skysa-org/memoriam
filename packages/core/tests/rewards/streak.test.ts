import { describe, expect, it } from 'vitest';

import { addDays, weekday } from '../../src/day.js';
import type { DayActivity } from '../../src/rewards/activity.js';
import { REPAIR_FLOOR, repairWords, streakOf } from '../../src/rewards/streak.js';

const START = '2026-09-01';
const day = (at: number): string => addDays(START, at);

const PRACTICE: DayActivity = { words: 100, passes: 4, reviews: 2, started: 20, ms: 60_000 };

/** Days practised from `start`; a number pair gives the words. */
const from = (start: string, ...at: readonly (number | readonly [number, number])[]) =>
	new Map(
		at.map((each) =>
			typeof each === 'number'
				? [addDays(start, each), PRACTICE]
				: [addDays(start, each[0]), { ...PRACTICE, words: each[1] }]
		)
	);

/** Days practised, by their place after START. */
const practised = (...at: readonly (number | readonly [number, number])[]) => from(START, ...at);

const range = (from: number, to: number): number[] =>
	Array.from({ length: to - from + 1 }, (_, at) => from + at);

describe('streakOf', () => {
	it('is none before anything is practised', () => {
		const streak = streakOf(new Map(), day(0));
		expect(streak).toMatchObject({ length: 0, best: 0, freezes: 0, practisedToday: false });
	});

	it('counts days in a row, and today is never missed', () => {
		const days = practised(...range(0, 4));
		expect(streakOf(days, day(4))).toMatchObject({ length: 5, practisedToday: true });
		// Today not practised yet: still five.
		expect(streakOf(days, day(5))).toMatchObject({ length: 5, practisedToday: false });
	});

	it('does not count a day with no pass finished', () => {
		const days = new Map([
			[day(0), PRACTICE],
			[day(1), { ...PRACTICE, passes: 0 }],
		]);
		expect(streakOf(days, day(1)).length).toBe(1);
	});

	it('earns a freeze each 7 days in a row, holds two, and spends one on a missed day', () => {
		expect(streakOf(practised(...range(0, 6)), day(6)).freezes).toBe(1);
		expect(streakOf(practised(...range(0, 20)), day(20)).freezes).toBe(2);
		// Day 7 missed: a freeze spent, and the streak goes on.
		const streak = streakOf(practised(...range(0, 6), 8, 9), day(9));
		expect(streak).toMatchObject({ length: 9, freezes: 0 });
		expect(streak.kept.get(day(7))).toBe('freeze');
	});

	it('offers a repair for a day missed with no freeze, and keeps the streak while it can be made', () => {
		const days = practised(0, 1, 2);
		const streak = streakOf(days, day(4));
		expect(streak.length).toBe(3);
		expect(streak.repair).toEqual({ missed: day(3), until: day(5), words: 200 });
	});

	it('is mended by a day of twice the usual practice, within two days', () => {
		const streak = streakOf(practised(0, 1, 2, 4, [5, 200], 6), day(6));
		expect(streak.length).toBe(6);
		expect(streak.kept.get(day(3))).toBe('repair');
		expect(streak.repair).toBeUndefined();
	});

	it('starts afresh from the days after a miss once the repair can no longer be made', () => {
		const streak = streakOf(practised(0, 1, 2, 4, 5, 6), day(6));
		expect(streak).toMatchObject({ length: 3, best: 5 });
		expect(streak.repair).toBeUndefined();
		const lapsed = streakOf(practised(0, 1, 2), day(6));
		expect(lapsed.length).toBe(0);
	});

	it('neither counts nor breaks on the rest day', () => {
		const rest = weekday(day(3));
		const streak = streakOf(practised(0, 1, 2, 4), day(4), { restDay: rest });
		expect(streak.length).toBe(4);
		expect(streak.kept.get(day(3))).toBe('rest');
		// Practised on it, it counts like any other day.
		expect(streakOf(practised(...range(0, 4)), day(4), { restDay: rest }).length).toBe(5);
	});

	it('marks the day each milestone was first reached', () => {
		const streak = streakOf(practised(...range(0, 29)), day(29));
		expect([...streak.reached]).toEqual([
			[7, day(6)],
			[30, day(29)],
		]);
	});

	it('welcomes back practice after a week or more without', () => {
		expect(streakOf(practised(0, 8), day(8)).comebacks).toEqual([day(8)]);
		expect(streakOf(practised(0, 7), day(7)).comebacks).toEqual([]);
	});
});

/**
 * A streak that begins on or after this day is banked one freeze
 * (docs/ARCHITECTURE.md#rewards). Dates before it are the streaks people
 * already have, and those counts stay as they were earned.
 */
const OPENING = '2026-12-01';

describe('a freeze at the start of a streak', () => {
	it('banks one when the streak begins on or after 2026-12-01, and still holds at most two', () => {
		expect(streakOf(from(OPENING, 0), OPENING).freezes).toBe(1);
		// The seventh day earns a second. The fourteenth would be a third.
		expect(streakOf(from(OPENING, ...range(0, 6)), addDays(OPENING, 6)).freezes).toBe(2);
		expect(streakOf(from(OPENING, ...range(0, 13)), addDays(OPENING, 13)).freezes).toBe(2);
	});

	it('spends that freeze on a day missed, and the streak carries on', () => {
		const streak = streakOf(from(OPENING, 0, 1, 3), addDays(OPENING, 3));
		expect(streak).toMatchObject({ length: 3, freezes: 0 });
		expect(streak.kept.get(addDays(OPENING, 2))).toBe('freeze');
		expect(streak.repair).toBeUndefined();
		// Seven practised days after it was spent earn one back, and not two.
		const again = streakOf(from(OPENING, 0, 1, ...range(3, 9)), addDays(OPENING, 9));
		expect(again).toMatchObject({ length: 9, freezes: 1 });
		expect(again.kept.get(addDays(OPENING, 2))).toBe('freeze');
	});

	it('mends the next miss after that freeze is spent, without banking another', () => {
		const streak = streakOf(from(OPENING, 0, 1, [4, 200]), addDays(OPENING, 4));
		expect(streak.kept.get(addDays(OPENING, 2))).toBe('freeze');
		expect(streak.kept.get(addDays(OPENING, 3))).toBe('repair');
		expect(streak).toMatchObject({ length: 3, freezes: 0 });
		expect(streak.repair).toBeUndefined();
	});

	it('offers a repair once that freeze is gone', () => {
		const streak = streakOf(from(OPENING, 0, 1), addDays(OPENING, 4));
		expect(streak.kept.get(addDays(OPENING, 2))).toBe('freeze');
		expect(streak.repair).toEqual({
			missed: addDays(OPENING, 3),
			until: addDays(OPENING, 5),
			words: 200,
		});
		expect(streak).toMatchObject({ length: 2, freezes: 0 });
	});

	it('does not add one to a streak that began before 2026-12-01', () => {
		// Seven days still earn one, not two, and a miss in the first week is not covered.
		expect(streakOf(practised(...range(0, 6)), day(6)).freezes).toBe(1);
		const early = streakOf(practised(0, 1, 3), day(3));
		expect(early.freezes).toBe(0);
		expect(early.kept.has(day(2))).toBe(false);
		expect(early.repair?.missed).toBe(day(2));
		// Still running on the day the rule begins: the count is the one it earned.
		const began = addDays(OPENING, -7);
		const across = streakOf(from(began, ...range(0, 7)), OPENING);
		expect(across).toMatchObject({ length: 8, freezes: 1 });
		expect(across.kept.size).toBe(0);
	});

	it('banks one again when practice comes back after the streak has lapsed', () => {
		const streak = streakOf(from(OPENING, 0, 1, 10), addDays(OPENING, 10));
		expect(streak).toMatchObject({ length: 1, freezes: 1 });
		expect(streak.comebacks).toEqual([addDays(OPENING, 10)]);
	});

	it('uses an opening freeze on Dec 6 for a new user practising every other day', () => {
		const streak = streakOf(from('2026-12-01', 0, 2, 4), '2026-12-07');
		expect(streak.kept.get('2026-12-06')).toBe('freeze');
		expect(streak).toMatchObject({ length: 1, freezes: 0 });
		expect(streak.repair).toBeUndefined();
	});

	it('keeps the opening freeze through a miss for a streak started during a repair window', () => {
		const days = from('2026-11-30', 0, 2);
		expect(streakOf(days, '2026-12-03').repair?.missed).toBe('2026-12-01');
		const streak = streakOf(days, '2026-12-04');
		expect(streak.kept.get('2026-12-03')).toBe('freeze');
		expect(streak.kept.has('2026-12-01')).toBe(false);
		expect(streak).toMatchObject({ length: 1, freezes: 0 });
		expect(streak.repair).toBeUndefined();
	});

	it('grants one to the next streak after a break, and does not rewrite the days before it', () => {
		// Three days before the rule, a miss on the day it begins, then the repair lapses.
		const first = addDays(OPENING, -3);
		const streak = streakOf(from(first, 0, 1, 2, 5, 6), addDays(first, 6));
		expect(streak).toMatchObject({ length: 2, freezes: 1, best: 4 });
		expect(streak.kept.has(addDays(first, 3))).toBe(false);
		expect(streak.repair).toBeUndefined();
	});
});

describe('repairWords', () => {
	it('asks for twice the usual day, and never less than the floor', () => {
		expect(repairWords(practised([0, 50], [1, 70], [2, 300]), day(3))).toBe(140);
		expect(repairWords(practised([0, 5]), day(3))).toBe(REPAIR_FLOOR);
		expect(repairWords(new Map(), day(3))).toBe(REPAIR_FLOOR);
	});
});
