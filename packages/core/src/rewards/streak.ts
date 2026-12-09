import { addDays, daysBetween, weekday } from '../day.js';
import { median } from '../practice/pass.js';
import type { DayActivity } from './activity.js';

/**
 * The streak, worked out afresh from the days practised
 * (docs/ARCHITECTURE.md#rewards). It needs nothing stored, so it syncs as the
 * activity files do, and it is forgiving by design (`docs/research.md` §5):
 *
 * - a day counts once any pass is finished on it, on any device;
 * - a streak that begins on or after 2026-12-01 is banked one freeze, and a
 *   streak that began earlier is not given one after the fact;
 * - each 7 days in a row earns another, and at most 2 are held; a freeze is
 *   spent by itself on a day missed;
 * - a day missed with no freeze can be mended within 2 days by a day of twice
 *   the usual practice;
 * - a weekly rest day, if one is chosen, neither counts nor breaks it;
 * - today is never missed: it is not over.
 */

const MAX_FREEZES = 2;
/** Days in a row that earn a freeze. */
const FREEZE_EVERY = 7;
/**
 * The first day a new streak is banked one freeze (docs/ARCHITECTURE.md#rewards).
 * A streak that began earlier keeps the count it earned.
 */
const OPENING_FREEZE_FROM = '2026-12-01';
/** Days after a miss in which a repair can be made. */
const REPAIR_DAYS = 2;
/** Practised days a usual day is measured over. */
const USUAL_DAYS = 28;
/** The fewest words a repair asks for. */
export const REPAIR_FLOOR = 40;
/** Days without practice that make coming back a comeback. */
const BREAK_DAYS = 7;
/** Streak lengths worth marking: each a badge (`badges.ts`). */
const STREAK_MILESTONES: readonly number[] = [7, 30, 100, 365];

/** How a day that was not practised was kept from breaking the streak. */
export type Kept = 'freeze' | 'repair' | 'rest';

export interface Streak {
	/** Days practised in the streak that runs to today; 0 for none. */
	readonly length: number;
	/** The longest streak there has been. */
	readonly best: number;
	/** Freezes held. */
	readonly freezes: number;
	readonly practisedToday: boolean;
	/** The days not practised that the streak kept, and how. */
	readonly kept: ReadonlyMap<string, Kept>;
	/** The day each milestone length was first reached. */
	readonly reached: ReadonlyMap<number, string>;
	/** Days practice came back after a break of `BREAK_DAYS` or more. */
	readonly comebacks: readonly string[];
	/** A day missed that `words` words of practice by the end of `until` would mend. */
	readonly repair?: Readonly<{ missed: string; until: string; words: number }>;
}

export interface StreakOptions {
	/** The weekly rest day: 0 for Sunday, to 6 for Saturday. */
	readonly restDay?: number;
}

export const NO_STREAK: Streak = {
	length: 0,
	best: 0,
	freezes: 0,
	practisedToday: false,
	kept: new Map(),
	reached: new Map(),
	comebacks: [],
};

const practised = (day: DayActivity | undefined): day is DayActivity => (day?.passes ?? 0) > 0;

/** The words a repair asks for: twice a usual day before `missed`, and at least the floor. */
export const repairWords = (days: ReadonlyMap<string, DayActivity>, missed: string): number => {
	const before = [...days]
		.filter(([day, activity]) => day < missed && practised(activity))
		.sort(([a], [b]) => (a < b ? -1 : 1))
		.slice(-USUAL_DAYS)
		.map(([, activity]) => activity.words);
	return Math.max(REPAIR_FLOOR, 2 * (median(before) ?? 0));
};

/** The streak on `today`, from each day's practice, every device's summed (`dayTotals`). */
export const streakOf = (
	days: ReadonlyMap<string, DayActivity>,
	today: string,
	{ restDay }: StreakOptions = {}
): Streak => {
	const first = [...days.keys()].sort().find((day) => practised(days.get(day)));
	if (first === undefined || first > today) return NO_STREAK;

	/* eslint-disable functional/no-let, functional/no-loop-statements, functional/immutable-data -- The replay updates state owned by this call and keeps the web bundle within budget. */
	const kept = new Map<string, Kept>();
	const reached = new Map<number, string>();
	const comebacks: string[] = [];
	const missed: string[] = [];
	let length = 0;
	let best = 0;
	let freezes = 0;
	let inARow = 0;
	let last: string | undefined;
	// Practice after the last uncovered miss may become the next streak.
	let sinceMiss = 0;
	let openingAfterMiss = 0;

	const clearRepair = () => {
		missed.length = 0;
		sinceMiss = 0;
		openingAfterMiss = 0;
	};
	const settle = (day: string) => {
		const firstMiss = missed[0];
		if (firstMiss === undefined || daysBetween(firstMiss, day) < REPAIR_DAYS) return;
		length = sinceMiss;
		inARow = sinceMiss;
		freezes = Math.min(MAX_FREEZES, freezes + openingAfterMiss);
		clearRepair();
	};

	const practise = (day: string, words: number) => {
		if (last !== undefined && daysBetween(last, day) > BREAK_DAYS) comebacks.push(day);
		last = day;
		const opening = day >= OPENING_FREEZE_FROM ? 1 : 0;
		inARow += 1;
		const earned = inARow % FREEZE_EVERY === 0 ? 1 : 0;
		freezes = Math.min(MAX_FREEZES, freezes + earned + (length === 0 ? opening : 0));
		length += 1;
		best = Math.max(best, length);
		if (STREAK_MILESTONES.includes(length) && !reached.has(length)) reached.set(length, day);

		const firstMiss = missed[0];
		if (firstMiss === undefined) return;
		if (words >= repairWords(days, firstMiss)) {
			for (const repaired of missed) kept.set(repaired, 'repair');
			clearRepair();
			return;
		}
		if (sinceMiss === 0) openingAfterMiss = opening;
		sinceMiss += 1;
	};

	const miss = (day: string) => {
		if (restDay === weekday(day)) {
			kept.set(day, 'rest');
			return;
		}
		// The new streak's opening freeze can cover the day the old repair window closes.
		if (openingAfterMiss) settle(day);
		if (freezes) {
			freezes -= 1;
			inARow = 0;
			kept.set(day, 'freeze');
			return;
		}
		missed.push(day);
		sinceMiss = 0;
		openingAfterMiss = 0;
	};

	const elapsed = daysBetween(first, today);
	for (let offset = 0; offset <= elapsed; offset += 1) {
		const day = addDays(first, offset);
		const activity = days.get(day);
		const wasPractised = practised(activity);
		if (!wasPractised && (day === today || length === 0)) continue;
		if (wasPractised) practise(day, activity.words);
		else miss(day);
		settle(day);
	}
	/* eslint-enable functional/no-let, functional/no-loop-statements, functional/immutable-data */
	const firstMiss = missed[0];
	return {
		length,
		best,
		freezes,
		practisedToday: practised(days.get(today)),
		kept,
		reached,
		comebacks,
		...(firstMiss !== undefined && {
			repair: {
				missed: firstMiss,
				until: addDays(firstMiss, REPAIR_DAYS),
				words: repairWords(days, firstMiss),
			},
		}),
	};
};
