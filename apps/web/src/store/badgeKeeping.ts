import type { Badge } from '@memoriam/core';
import { createStore } from '@skysa/client';
import { cell } from '@skysa/storage';
import { liveQuery } from 'dexie';

import type { MemoriamDatabase } from './db.js';
import { readRewards, recordBadges } from './rewards.js';
import { readSettings } from './settings.js';

const published = createStore<readonly Badge[]>([]);

/** The badges just written down, while quiet mode was off, until the notice of them is cleared. */
export const earnedBadges: Readonly<{
	subscribe: (listener: () => void) => () => void;
	get: () => readonly Badge[];
	clear: () => void;
}> = {
	subscribe: published.subscribe,
	get: published.get,
	clear: () => {
		published.set([]);
	},
};

export type BadgeKeepingDeps = Readonly<{
	db: MemoriamDatabase;
	record?: typeof recordBadges | undefined;
}>;

type Earned = ReadonlyMap<Badge, string>;

const named = (badges: Earned): string => [...badges.keys()].join(' ');

/** Writes each set of badges earned down once, one write at a time, and publishes it to `earnedBadges` unless quiet mode is on. */
export const startBadgeKeeping = ({
	db,
	record = recordBadges,
}: BadgeKeepingDeps): (() => void) => {
	const tried = cell('');
	const writing = cell(false);
	const waiting = cell<Earned | undefined>(undefined);

	const written = async (badges: Earned): Promise<ReadonlySet<Badge>> => {
		if (!(await record(db, badges))) return new Set();
		const { quiet } = await readSettings(db);
		if (!quiet) published.set([...badges.keys()]);
		return new Set(badges.keys());
	};

	const keep = (badges: Earned): void => {
		if (badges.size === 0 || named(badges) === tried.current) return;
		if (writing.current) {
			waiting.current = badges;
			return;
		}
		tried.current = named(badges);
		writing.current = true;
		void written(badges)
			.catch(() => new Set<Badge>())
			.then((done) => {
				writing.current = false;
				const next = waiting.current;
				waiting.current = undefined;
				if (next !== undefined)
					keep(new Map([...next].filter(([badge]) => !done.has(badge))));
			});
	};

	const subscription = liveQuery(() => readRewards(db)).subscribe({
		next: (rewards) => {
			keep(rewards.unrecorded);
		},
		error: () => undefined,
	});
	return () => {
		subscription.unsubscribe();
	};
};
