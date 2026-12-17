import {
	activityPath,
	addDays,
	type Badge,
	chunkPassage,
	localDay,
	readActivity,
} from '@memoriam/core';
import type { ApiClient, Connection, SchedulerStatus } from '@skysa/client';
import { ROOT } from '@skysa/storage';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { startBackground } from '../src/background.js';
import { sleep } from '../src/framework/kit.js';
import { earnedBadges, startBadgeKeeping } from '../src/store/badgeKeeping.js';
import { bindLibrary } from '../src/store/connection.js';
import type { MemoriamDatabase } from '../src/store/db.js';
import { createPassage, rowFor } from '../src/store/passages.js';
import { startStorageKeeping, type StorageApi } from '../src/store/persistence.js';
import { recordBadges } from '../src/store/rewards.js';
import { saveSetting } from '../src/store/settings.js';
import { startSyncKeeping } from '../src/sync/keeping.js';
import { holdCredential } from './support/connection.js';
import { freshDatabase } from './support/db.js';
import { deferred } from './support/deferred.js';

const CONNECTION: Connection = {
	id: 'c1',
	provider: 'dropbox',
	displayName: 'Ann',
	accountId: 'account-1',
	createdAt: 0,
	lastUsedAt: null,
	grantId: 'grant-1',
};

const server = () => {
	const connection = vi.fn(() => Promise.resolve({ ok: true, value: CONNECTION } as const));
	const client = { withCredential: () => ({ connection }) } as unknown as Pick<
		ApiClient,
		'withCredential'
	>;
	return { connection, client };
};

const IDLE: SchedulerStatus = { phase: 'idle', conflicts: [] };

const schedulerSaying = (first: Partial<SchedulerStatus> = {}) => {
	const said = new Map<'status', SchedulerStatus>([['status', { ...IDLE, ...first }]]);
	const listeners = new Set<(status: SchedulerStatus) => void>();
	return {
		status: () => said.get('status') ?? IDLE,
		subscribe: (listener: (status: SchedulerStatus) => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		say: (status: Partial<SchedulerStatus>) => {
			const now = { ...IDLE, ...status };
			said.set('status', now);
			listeners.forEach((listener) => {
				listener(now);
			});
		},
	};
};

const bound = async (database: MemoriamDatabase) => {
	await holdCredential(database, 'c1');
	await bindLibrary(database, { connectionId: 'c1', provider: 'dropbox', displayName: 'Ann' });
};

const started = (stop: () => void) => {
	onTestFinished(stop);
	return stop;
};

const today = () => localDay(new Date());
const year = () => Number(today().slice(0, 4));
const TEXT = 'Jesus wept.\n';
const KEY = chunkPassage(TEXT, 1)?.chunks[0]?.key ?? '';

const learnt = async (database: MemoriamDatabase) => {
	const passage = await createPassage(database, {
		title: 'Jesus wept',
		reference: '',
		collection: ROOT,
		text: TEXT,
	});
	await database.notes.put({
		...passage,
		source: passage.source.replace(
			'chunker: 1\n',
			`chunker: 1\nprogress:\n  ${KEY}: { level: 5, due: ${addDays(today(), 30)}, learnt: ${today()} }\n`
		),
	});
};

const activityRow = (source: string) =>
	rowFor({
		connectionId: 'local',
		id: `activity-${String(year())}`,
		path: activityPath(year()),
		source,
		createdAt: 0,
		updatedAt: 0,
	});

const weekPractised = (database: MemoriamDatabase) =>
	database.notes.put(
		activityRow(
			`---\ndays:\n${[6, 5, 4, 3, 2, 1, 0]
				.map(
					(back) =>
						`  ${addDays(today(), -back)}~other: { words: 30, passes: 2, reviews: 0, started: 0, ms: 60000 }\n`
				)
				.join('')}---\n`
		)
	);

const badgesRecorded = async (database: MemoriamDatabase) =>
	readActivity((await database.notes.get(['local', `activity-${String(year())}`]))?.source ?? '')
		.badges;

const published = () => {
	const seen: (readonly Badge[])[] = [];
	onTestFinished(
		earnedBadges.subscribe(() => {
			seen.push(earnedBadges.get());
		})
	);
	onTestFinished(earnedBadges.clear);
	return seen;
};

describe('keeping the binding in step', () => {
	it('claims the connection once a start', async () => {
		const database = freshDatabase();
		await bound(database);
		const { connection, client } = server();
		const scheduler = schedulerSaying();
		const stop = started(startSyncKeeping({ db: database, client, scheduler }));
		await vi.waitFor(() => {
			expect(connection).toHaveBeenCalledOnce();
		});
		scheduler.say({ phase: 'syncing' });
		await sleep(30);
		expect(connection).toHaveBeenCalledOnce();
		stop();
	});

	it('asks after the account once each time the status comes to a refusal of the credential', async () => {
		const database = freshDatabase();
		await bound(database);
		const { connection, client } = server();
		const scheduler = schedulerSaying();
		started(startSyncKeeping({ db: database, client, scheduler }));
		await vi.waitFor(() => {
			expect(connection).toHaveBeenCalledTimes(1);
		});

		scheduler.say({ phase: 'attention', refusal: 'credential_revoked' });
		scheduler.say({ phase: 'attention', refusal: 'credential_revoked', error: 'again' });
		await vi.waitFor(() => {
			expect(connection).toHaveBeenCalledTimes(2);
		});
		scheduler.say({ phase: 'idle' });
		scheduler.say({ phase: 'attention', refusal: 'not_entitled' });
		scheduler.say({ phase: 'attention', refusal: 'credential_required' });
		await vi.waitFor(() => {
			expect(connection).toHaveBeenCalledTimes(3);
		});
		await sleep(30);
		expect(connection).toHaveBeenCalledTimes(3);
	});

	it('asks after the account at the start when the status already shows a refusal', async () => {
		const database = freshDatabase();
		await bound(database);
		const { connection, client } = server();
		const scheduler = schedulerSaying({ phase: 'attention', refusal: 'credential_required' });
		started(startSyncKeeping({ db: database, client, scheduler }));
		await vi.waitFor(() => {
			expect(connection).toHaveBeenCalledTimes(2);
		});
	});
});

describe('keeping storage', () => {
	const browser = (answer: () => Promise<boolean>) => ({
		persisted: () => Promise.resolve(false),
		persist: vi.fn(answer),
	});

	it('asks once there is a passage, and never twice at once', async () => {
		const database = freshDatabase();
		const answer = deferred();
		const storage = browser(async () => {
			await answer.promise;
			return true;
		}) satisfies StorageApi;
		started(startStorageKeeping({ db: database, storage, now: () => Date.now() }));
		await sleep(30);
		expect(storage.persist).not.toHaveBeenCalled();

		await createPassage(database, { title: 'A', reference: '', collection: ROOT, text: TEXT });
		await vi.waitFor(() => {
			expect(storage.persist).toHaveBeenCalledOnce();
		});
		await createPassage(database, { title: 'B', reference: '', collection: ROOT, text: TEXT });
		await sleep(30);
		expect(storage.persist).toHaveBeenCalledOnce();
		answer.resolve();
		await createPassage(database, { title: 'C', reference: '', collection: ROOT, text: TEXT });
		await sleep(30);
		expect(storage.persist).toHaveBeenCalledOnce();
	});

	it('asks again on a later change once the answer was that it was not asked', async () => {
		const database = freshDatabase();
		const storage = browser(() => Promise.resolve(false)) satisfies StorageApi;
		started(startStorageKeeping({ db: database, storage, now: () => Date.now() }));
		await database.notes.put(activityRow('---\ndays: {}\n---\n'));
		await sleep(30);
		expect(storage.persist).not.toHaveBeenCalled();

		await createPassage(database, { title: 'A', reference: '', collection: ROOT, text: TEXT });
		await vi.waitFor(() => {
			expect(storage.persist).toHaveBeenCalledOnce();
		});
	});
});

describe('keeping badges', () => {
	it('writes two sets that come close together one after the other, and publishes both', async () => {
		const database = freshDatabase();
		const seen = published();
		const first = deferred();
		const calls: (readonly Badge[])[] = [];
		const busy = new Map<'now' | 'most', number>([
			['now', 0],
			['most', 0],
		]);
		const record: typeof recordBadges = async (db, badges) => {
			calls.push([...badges.keys()]);
			busy.set('now', (busy.get('now') ?? 0) + 1);
			busy.set('most', Math.max(busy.get('most') ?? 0, busy.get('now') ?? 0));
			if (calls.length === 1) await first.promise;
			const done = await recordBadges(db, badges);
			busy.set('now', (busy.get('now') ?? 0) - 1);
			return done;
		};
		started(startBadgeKeeping({ db: database, record }));

		await learnt(database);
		await vi.waitFor(() => {
			expect(calls).toEqual([['first-learnt']]);
		});
		await weekPractised(database);
		await sleep(30);
		expect(calls).toHaveLength(1);
		first.resolve();

		await vi.waitFor(() => {
			expect(calls).toEqual([['first-learnt'], ['streak-7']]);
		});
		await vi.waitFor(() => {
			expect(seen).toEqual([['first-learnt'], ['streak-7']]);
		});
		expect(busy.get('most')).toBe(1);
		expect([...(await badgesRecorded(database)).keys()].sort()).toEqual([
			'first-learnt',
			'streak-7',
		]);
	});

	it('does not try a set again whose write failed', async () => {
		const database = freshDatabase();
		const seen = published();
		const record = vi.fn<typeof recordBadges>(() => Promise.resolve(false));
		started(startBadgeKeeping({ db: database, record }));
		await learnt(database);
		await vi.waitFor(() => {
			expect(record).toHaveBeenCalledOnce();
		});
		await saveSetting(database, 'newWords', 2);
		await saveSetting(database, 'newWords', 3);
		await sleep(30);
		expect(record).toHaveBeenCalledOnce();
		expect(seen).toEqual([]);
	});

	it('does not try a set again whose write threw', async () => {
		const database = freshDatabase();
		const record = vi.fn<typeof recordBadges>(() => Promise.reject(new Error('no')));
		started(startBadgeKeeping({ db: database, record }));
		await learnt(database);
		await vi.waitFor(() => {
			expect(record).toHaveBeenCalledOnce();
		});
		await saveSetting(database, 'newWords', 2);
		await sleep(30);
		expect(record).toHaveBeenCalledOnce();
	});

	it('writes a badge earned in quiet mode down, and does not publish it', async () => {
		const database = freshDatabase();
		const seen = published();
		await saveSetting(database, 'quiet', true);
		started(startBadgeKeeping({ db: database }));
		await learnt(database);
		await vi.waitFor(async () => {
			expect((await badgesRecorded(database)).get('first-learnt')).toBe(today());
		});
		await sleep(30);
		expect(seen).toEqual([]);
		expect(earnedBadges.get()).toEqual([]);
	});
});

describe('the background', () => {
	it('starts every service, and a closed database neither throws nor rejects unhandled', async () => {
		const database = freshDatabase();
		await bound(database);
		await learnt(database);
		const unhandled: unknown[] = [];
		const onUnhandled = (reason: unknown) => {
			unhandled.push(reason);
		};
		process.on('unhandledRejection', onUnhandled);
		onTestFinished(() => {
			process.off('unhandledRejection', onUnhandled);
		});
		const { client } = server();
		const storage = {
			persisted: () => Promise.resolve(false),
			persist: vi.fn(() => Promise.resolve(true)),
		};
		const stop = started(
			startBackground({
				db: database,
				client,
				scheduler: schedulerSaying(),
				storage,
				now: () => Date.now(),
			})
		);
		database.close();
		await createPassage(database, {
			title: 'B',
			reference: '',
			collection: ROOT,
			text: TEXT,
		}).catch(() => undefined);
		await sleep(50);
		expect(unhandled).toEqual([]);
		expect(() => {
			stop();
		}).not.toThrow();
	});
});
