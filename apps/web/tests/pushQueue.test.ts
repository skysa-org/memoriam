import {
	chunkPassage,
	mergeFile,
	parsePassageFile,
	PASSAGE_FORMAT,
	syncsHidden,
} from '@memoriam/core';
import { isHidden, ROOT, type StorageProvider } from '@skysa/storage';
import { createFakeProvider, type FakeProvider } from '@skysa/storage/testing';
import { createSyncEngine, type SyncStore } from '@skysa/sync';
import { describe, expect, it } from 'vitest';

import { createCollection, deleteCollection, renameCollection } from '../src/store/collections.js';
import { bindLibrary } from '../src/store/connection.js';
import { LOCAL_CONNECTION_ID, type MemoriamDatabase, type NoteRecord } from '../src/store/db.js';
import {
	createPassage,
	deletePassage,
	type PassageDetails,
	passageText,
	restorePassages,
	updatePassage,
} from '../src/store/passages.js';
import { recordPass } from '../src/store/practice.js';
import { pendingOpCount } from '../src/store/queue.js';
import { isLive } from '../src/store/rowStates.js';
import { createDexieSyncStore } from '../src/sync/store.js';
import { freshDatabase } from './support/db.js';

/**
 * The push queue a change here leaves behind, sent: skysa-notes'
 * `tests/queue.test.ts`, as Memoriam's writers make the changes. Each ends with
 * the device and the remote agreeing, and nothing left to send.
 */

const CONNECTION = 'dropbox-1';
const NOW = () => new Date('2026-10-13T10:00:00Z');

const details = (title: string, text = `${title}, the words.\n`, collection = ROOT) =>
	({ title, reference: '', collection, text }) satisfies PassageDetails;

const engineFor = (store: SyncStore, provider: StorageProvider) =>
	createSyncEngine({
		provider,
		store,
		document: PASSAGE_FORMAT,
		syncsHidden,
		now: NOW,
		merge: mergeFile,
	});

const connected = async () => {
	const db = freshDatabase();
	await bindLibrary(db, { connectionId: CONNECTION, provider: 'dropbox' });
	const store = createDexieSyncStore(db, { connectionId: CONNECTION });
	const fake = createFakeProvider();
	await fake.ensureRoot();
	const engineOver = (provider: StorageProvider) => engineFor(store, provider);
	return { db, store, fake, engine: engineOver(fake), engineOver };
};

/** Every file on the remote, by path, leaving out the app's own. */
const remoteFiles = (fake: FakeProvider) =>
	Object.fromEntries(
		fake
			.snapshot()
			.filter((entry) => entry.kind === 'file' && !isHidden(entry.path))
			.map((entry) => [entry.path, fake.contentAt(entry.path)])
	);

/** Every live passage, by path, as its file. */
const localFiles = async (db: MemoriamDatabase) =>
	Object.fromEntries(
		(await db.notes.toArray())
			.filter((note) => isLive(note) && !isHidden(note.path))
			.map((note) => [note.path, note.source])
	);

/** Both sides agree, and nothing is left to send. */
const expectMirrored = async (db: MemoriamDatabase, fake: FakeProvider) => {
	expect(remoteFiles(fake)).toEqual(await localFiles(db));
	expect(await db.opQueue.count()).toBe(0);
	expect((await db.notes.toArray()).filter((note) => note.dirty === 1)).toEqual([]);
};

/**
 * The provider, with `action` run the first time `operation` has reached the
 * remote and before the engine hears back: the user carrying on while a
 * request is in flight.
 */
const inFlight = (
	fake: FakeProvider,
	operation: 'write' | 'move' | 'delete',
	action: () => Promise<unknown>
): StorageProvider => {
	const fired = new Set<string>();
	const once = async () => {
		if (fired.has(operation)) return;
		fired.add(operation);
		await action();
	};
	return {
		...fake,
		write: async (path, content, options) => {
			const entry = await fake.write(path, content, options);
			if (operation === 'write') await once();
			return entry;
		},
		move: async (entry, target) => {
			const moved = await fake.move(entry, target);
			if (operation === 'move') await once();
			return moved;
		},
		delete: async (entry) => {
			await fake.delete(entry);
			if (operation === 'delete') await once();
		},
	};
};

const row = (db: MemoriamDatabase, id: string) => db.notes.get([LOCAL_CONNECTION_ID, id]);

/** A pass on the passage's first chunk. */
const practice = (db: MemoriamDatabase, passage: NoteRecord, level: number) => {
	const [key = ''] =
		chunkPassage(parsePassageFile(passage.source).body, 1)?.chunks.map((chunk) => chunk.key) ??
		[];
	return recordPass(db, {
		id: passage.id,
		key,
		device: 'here',
		update: () => ({ level, reviewed: '2026-10-13T09:00:00Z' }),
		activity: { words: 3, passes: 1, reviews: 0, ms: 1000 },
	});
};

describe('changes here, pushed', () => {
	it('mirrors passages and collections made, edited, renamed, moved and deleted', async () => {
		const { db, fake, engine } = await connected();
		const plan = await createPassage(db, details('Plan'));
		const gone = await createPassage(db, details('Gone'));
		await createCollection(db, 'Empty');
		expect((await engine.sync()).status).toBe('ok');
		await expectMirrored(db, fake);

		await createCollection(db, 'Work');
		await updatePassage(db, plan.id, details('Roadmap', 'More words.\n', 'Work'));
		await practice(db, (await row(db, plan.id)) ?? plan, 2);
		await deletePassage(db, gone.id);
		const result = await engine.sync();

		expect(result).toMatchObject({ status: 'ok', conflicts: [] });
		await expectMirrored(db, fake);
		expect(Object.keys(remoteFiles(fake))).toEqual(['Work/roadmap.md']);
		expect(fake.snapshot().map((entry) => entry.path)).toContain('Empty');
	});

	it('owes nothing once a passage moved as it was has been sent', async () => {
		const { db, fake, engine } = await connected();
		const plan = await createPassage(db, details('Plan'));
		await engine.sync();

		await updatePassage(db, plan.id, details('Plan', 'Plan, the words.\n', 'Work'));
		expect(await row(db, plan.id)).toMatchObject({ path: 'Work/plan.md', dirty: 0 });
		expect((await engine.sync()).status).toBe('ok');

		await expectMirrored(db, fake);
		expect(fake.callLog().filter((call) => call.op === 'write')).toHaveLength(1);
	});

	it('writes a passage retitled before its first push once, at its final name', async () => {
		const { db, fake, engine } = await connected();
		const made = await createPassage(db, details('Plan'));
		await updatePassage(db, made.id, details('Roadmap'));

		expect((await engine.sync()).status).toBe('ok');

		await expectMirrored(db, fake);
		expect(fake.callLog().filter((call) => call.op === 'write')).toHaveLength(1);
		expect(fake.callLog().filter((call) => call.op === 'move')).toEqual([]);
	});

	it('carries a renamed collection and everything in it', async () => {
		const { db, fake, engine } = await connected();
		await createPassage(db, details('A', 'A.\n', 'Work'));
		await createPassage(db, details('B', 'B.\n', 'Work'));
		await engine.sync();

		await renameCollection(db, 'Work', 'Play');
		expect((await engine.sync()).status).toBe('ok');

		await expectMirrored(db, fake);
		expect(Object.keys(remoteFiles(fake)).sort()).toEqual(['Play/a.md', 'Play/b.md']);
		expect(fake.snapshot().map((entry) => entry.path)).not.toContain('Work');
	});

	it('removes the passages of a deleted collection, and the collection', async () => {
		const { db, fake, engine } = await connected();
		await createPassage(db, details('A', 'A.\n', 'Work'));
		await createPassage(db, details('Kept'));
		await engine.sync();

		await deleteCollection(db, 'Work');
		expect((await engine.sync()).status).toBe('ok');

		await expectMirrored(db, fake);
		expect(Object.keys(remoteFiles(fake))).toEqual(['kept.md']);
		expect(fake.snapshot().map((entry) => entry.path)).not.toContain('Work');
	});

	it('leaves the remote alone for a passage deleted and put back between syncs', async () => {
		const { db, fake, engine } = await connected();
		const made = await createPassage(db, details('Plan'));
		await engine.sync();

		const deleted = await deletePassage(db, made.id);
		await restorePassages(db, deleted === undefined ? [] : [deleted]);
		expect((await engine.sync()).status).toBe('ok');

		await expectMirrored(db, fake);
		expect(fake.callLog().filter((call) => call.op === 'delete')).toEqual([]);
	});

	it('makes no conflict copy for a new passage at the name of one just deleted', async () => {
		const { db, fake, engine } = await connected();
		const old = await createPassage(db, details('Plan', 'Old.\n'));
		await engine.sync();

		await deletePassage(db, old.id);
		const fresh = await createPassage(db, details('Plan', 'New.\n'));
		const result = await engine.sync();

		expect(result).toMatchObject({ status: 'ok', conflicts: [] });
		await expectMirrored(db, fake);
		expect(Object.values(remoteFiles(fake))).toEqual([(await row(db, fresh.id))?.source]);
	});

	it('counts queued operations until they are synced', async () => {
		const { db, engine } = await connected();
		expect(await pendingOpCount(db)).toBe(0);

		await createPassage(db, details('Plan'));
		await createCollection(db, 'Work');
		expect(await pendingOpCount(db)).toBe(2);
		expect(await pendingOpCount(db, LOCAL_CONNECTION_ID)).toBe(2);
		expect(await pendingOpCount(db, 'other')).toBe(0);

		expect((await engine.sync()).status).toBe('ok');
		expect(await pendingOpCount(db)).toBe(0);
	});

	it('sends only the delete for a passage edited and then deleted', async () => {
		const { db, fake, engine } = await connected();
		const made = await createPassage(db, details('Plan'));
		await engine.sync();
		await updatePassage(db, made.id, details('Plan', 'Thrown away.\n'));
		await deletePassage(db, made.id);

		await engine.sync();

		expect(fake.callLog().filter((call) => call.op === 'write')).toHaveLength(1);
		expect(remoteFiles(fake)).toEqual({});
		expect(await row(db, made.id)).toBeUndefined();
	});
});

describe('changes here while a push is in flight', () => {
	it('keeps a pass recorded while its write was on the way, and sends it next', async () => {
		const { db, fake, engineOver } = await connected();
		const made = await createPassage(db, details('Plan'));
		const engine = engineOver(inFlight(fake, 'write', () => practice(db, made, 3)));

		await engine.sync();

		const after = await row(db, made.id);
		expect(after?.dirty).toBe(1);
		expect(after?.remoteId).toBeDefined();

		expect((await engine.sync()).status).toBe('ok');
		await expectMirrored(db, fake);
		expect(fake.contentAt(made.path)).toContain('level: 3');
	});

	it('moves a passage retitled while the write making it was on the way', async () => {
		const { db, fake, engineOver } = await connected();
		const made = await createPassage(db, details('Plan'));
		const engine = engineOver(
			inFlight(fake, 'write', () => updatePassage(db, made.id, details('Roadmap')))
		);

		await engine.sync();
		expect((await engine.sync()).status).toBe('ok');

		await expectMirrored(db, fake);
		expect(Object.keys(remoteFiles(fake))).toEqual(['roadmap.md']);
	});

	it('writes a passage back that was put back while its delete was on the way', async () => {
		const { db, fake, engineOver } = await connected();
		const made = await createPassage(db, details('Plan', 'Keep.\n'));
		await engineOver(fake).sync();
		const deleted = await deletePassage(db, made.id);
		const engine = engineOver(
			inFlight(fake, 'delete', () =>
				restorePassages(db, deleted === undefined ? [] : [deleted])
			)
		);

		await engine.sync();
		expect((await row(db, made.id))?.deletedLocally).toBe(0);
		expect((await engine.sync()).status).toBe('ok');

		await expectMirrored(db, fake);
		expect(fake.contentAt('plan.md')).toContain('Keep.');
	});

	it('still removes the file when the write making it was in flight as the delete came', async () => {
		const { db, fake, engineOver } = await connected();
		const made = await createPassage(db, details('Plan'));
		const engine = engineOver(inFlight(fake, 'write', () => deletePassage(db, made.id)));

		await engine.sync();
		expect((await engine.sync()).status).toBe('ok');

		expect(remoteFiles(fake)).toEqual({});
		expect(await row(db, made.id)).toBeUndefined();
		expect(await db.opQueue.count()).toBe(0);
	});
});

/** What is queued, as `op path`, with ` (lazy)` after a lazy write, in order. */
const queuedOps = async (db: MemoriamDatabase): Promise<string[]> =>
	(await db.opQueue.orderBy('seq').toArray()).map(
		(op) => `${op.op} ${op.path}${op.lazy === true ? ' (lazy)' : ''}`
	);

describe('a pass’s write, and an edit’s (§10, "Push timing")', () => {
	it('queues what a pass changes as lazy: the passage and the day’s activity', async () => {
		const { db, engine } = await connected();
		const made = await createPassage(db, details('Plan'));
		await engine.sync();

		await practice(db, made, 2);
		await practice(db, (await row(db, made.id)) ?? made, 3);

		expect(await queuedOps(db)).toEqual([
			'write plan.md (lazy)',
			'write .memoriam/activity-2026.md (lazy)',
		]);
	});

	it('puts an edit’s write in place of a lazy one, at the back of the queue', async () => {
		const { db, fake, engine } = await connected();
		const made = await createPassage(db, details('Plan'));
		await engine.sync();
		await practice(db, made, 2);
		const lazy = (await db.opQueue.toArray()).find((op) => op.path === 'plan.md');

		await updatePassage(db, made.id, details('Plan', 'Other words.\n'));

		expect(await queuedOps(db)).toEqual([
			'write .memoriam/activity-2026.md (lazy)',
			'write plan.md',
		]);
		const eager = (await db.opQueue.toArray()).find((op) => op.path === 'plan.md');
		expect(eager?.seq).toBeGreaterThan(lazy?.seq ?? Infinity);
		expect((await engine.sync()).status).toBe('ok');
		await expectMirrored(db, fake);
	});

	it('leaves an edit’s write as it is when a pass follows it', async () => {
		const { db, engine } = await connected();
		const made = await createPassage(db, details('Plan'));
		await engine.sync();
		await updatePassage(db, made.id, details('Plan', 'Other words.\n'));

		await practice(db, (await row(db, made.id)) ?? made, 2);

		expect(await queuedOps(db)).toEqual([
			'write plan.md',
			'write .memoriam/activity-2026.md (lazy)',
		]);
	});

	it('owes a lazy write for a pass made while the last one’s was on its way', async () => {
		const { db, fake, engineOver } = await connected();
		const made = await createPassage(db, details('Plan'));
		await engineOver(fake).sync();
		await practice(db, made, 2);
		const passed = (await row(db, made.id)) ?? made;
		const engine = engineOver(inFlight(fake, 'write', () => practice(db, passed, 3)));

		await engine.sync();

		expect(await queuedOps(db)).toContain('write plan.md (lazy)');
		expect((await engine.sync()).status).toBe('ok');
		await expectMirrored(db, fake);
		expect(fake.contentAt('plan.md')).toContain('level: 3');
	});

	it('sends an edit made while a pass’s write was on its way, and not lazily', async () => {
		const { db, fake, engineOver } = await connected();
		const made = await createPassage(db, details('Plan'));
		await engineOver(fake).sync();
		await practice(db, made, 2);
		const engine = engineOver(
			inFlight(fake, 'write', () =>
				updatePassage(db, made.id, details('Plan', 'Other words.\n'))
			)
		);

		await engine.sync();

		expect(await queuedOps(db)).toContain('write plan.md');
		expect(await queuedOps(db)).not.toContain('write plan.md (lazy)');
		expect((await engine.sync()).status).toBe('ok');
		await expectMirrored(db, fake);
		expect(fake.contentAt('plan.md')).toContain('Other words.');
	});
});

describe('a passage moved on one device, on two devices', () => {
	const twoDevices = async () => {
		const fake = createFakeProvider();
		await fake.ensureRoot();
		const [here, there] = await Promise.all(
			[freshDatabase(), freshDatabase()].map(async (db) => {
				await bindLibrary(db, { connectionId: CONNECTION, provider: 'dropbox' });
				return {
					db,
					engine: engineFor(createDexieSyncStore(db, { connectionId: CONNECTION }), fake),
				};
			})
		);
		if (here === undefined || there === undefined) throw new Error('two devices');
		return { fake, here, there };
	};

	it('takes the other device’s edit without a conflict copy', async () => {
		const { fake, here, there } = await twoDevices();
		const plan = await createPassage(here.db, details('Plan'));
		await here.engine.sync();
		await there.engine.sync();

		await updatePassage(here.db, plan.id, details('Plan', 'Plan, the words.\n', 'Work'));
		await here.engine.sync();
		await there.engine.sync();
		await updatePassage(there.db, plan.id, details('Plan', 'New words.\n', 'Work'));
		await there.engine.sync();
		const result = await here.engine.sync();

		expect(result).toMatchObject({ status: 'ok', conflicts: [] });
		expect(Object.keys(remoteFiles(fake))).toEqual(['Work/plan.md']);
		await expectMirrored(here.db, fake);
		expect(passageText((await row(here.db, plan.id))?.source ?? '')).toBe('New words.\n');
	});

	it('lets it go when the other device deletes it', async () => {
		const { fake, here, there } = await twoDevices();
		const plan = await createPassage(here.db, details('Plan'));
		await here.engine.sync();
		await there.engine.sync();

		await updatePassage(there.db, plan.id, details('Plan', 'Plan, the words.\n', 'Work'));
		await there.engine.sync();
		await here.engine.sync();
		await deletePassage(here.db, plan.id);
		await here.engine.sync();
		await there.engine.sync();

		expect(remoteFiles(fake)).toEqual({});
		await expectMirrored(there.db, fake);
	});
});

describe('a passage deleted before its write was ever sent, on two devices', () => {
	it('leaves the other device’s passage where it is', async () => {
		const fake = createFakeProvider();
		await fake.ensureRoot();
		const mine = freshDatabase();
		const theirs = freshDatabase();
		await bindLibrary(mine, { connectionId: CONNECTION, provider: 'dropbox' });
		await bindLibrary(theirs, { connectionId: CONNECTION, provider: 'dropbox' });
		const mineStore = createDexieSyncStore(mine, { connectionId: CONNECTION });
		const theirsStore = createDexieSyncStore(theirs, { connectionId: CONNECTION });

		await createPassage(theirs, details('Plans', 'Keep me.\n'));
		const dropped = await createPassage(mine, details('Plans', 'No.\n'));
		await deletePassage(mine, dropped.id);

		const other = engineFor(theirsStore, fake);
		const engine = engineFor(
			mineStore,
			inFlight(fake, 'write', () => other.push())
		);
		await engine.push();
		await other.sync();
		await engine.sync();

		expect(Object.keys(remoteFiles(fake))).toEqual(['plans.md']);
		expect(fake.contentAt('plans.md')).toContain('Keep me.');
		expect(await localFiles(mine)).toEqual(await localFiles(theirs));
	});
});
