import { isWithin } from '@skysa/storage';
import type { PullBatch, SyncStore } from '@skysa/sync';

import type { MemoriamDatabase } from '../store/db.js';
import { isLive } from '../store/rowStates.js';
import { libraryTables } from '../store/scopes.js';
import { applyChange, applyConflict, readAll } from './storeApply.js';
import {
	fileKey,
	filesOf,
	foldersOf,
	notesOf,
	notesWithin,
	opsOf,
	ownFile,
	ownNote,
	queuedOp,
} from './storeLibrary.js';
import {
	heldBytesAreCurrent,
	LIBRARY,
	toSyncFile,
	toSyncFolder,
	toSyncNote,
	toSyncOp,
} from './storeRecords.js';
import { settle } from './storeSettle.js';

/**
 * The sync engine's `SyncStore` port, over the app's own IndexedDB tables:
 * skysa-notes' `sync/store.ts`, ported (docs/ARCHITECTURE.md §10, "The web
 * store"). The engine's promises that the type cannot state are checked by the
 * kit's contract suite (`describeSyncStoreContract`, `@skysa/sync/testing`),
 * registered against this store in `apps/web/tests/syncStore.test.ts`.
 *
 * Where it differs from skysa-notes':
 * - **One library.** Its rows stay under `LOCAL_CONNECTION_ID` whatever it is
 *   bound to, and the connection is the one `syncState` row. A store is made
 *   for a connection, and writes only while the library is still bound to it:
 *   one that was at the network when the library was let go, or bound to
 *   another account, brings back what belongs to nothing shown.
 * - **A merge** (`merge-note`) is carried out here, as a pull's change.
 * - **No pictures, pins or open notebooks**, which Memoriam has none of.
 *
 * Tombstones are notes like any other here. The port asks every read to see a
 * passage whose delete is still queued, because the row is what carries the
 * `remoteId` the delete needs; the screens are what hide them.
 *
 * Mapping, row access, applying a pull and settling an op are the modules
 * beside this file. This one is the port the engine is given.
 */

/** The library is no longer bound to the connection this store was made for. */
export class UnboundConnectionError extends Error {
	override readonly name = 'UnboundConnectionError';

	constructor(readonly connectionId: string) {
		super(`The library no longer syncs with connection ${connectionId}`);
	}
}

export interface DexieSyncStoreOptions {
	connectionId: string;
	/** For `createdAt` and friends; injectable so tests are deterministic. */
	now?: () => number;
}

export { toSyncOp };

export const createDexieSyncStore = (
	db: MemoriamDatabase,
	options: DexieSyncStoreOptions
): SyncStore => {
	const { connectionId } = options;
	const now = options.now ?? Date.now;

	/**
	 * Every write, and only while the library is still bound to this
	 * connection. Checked in the transaction, which binding locks too, so the
	 * two cannot interleave.
	 */
	const inTransaction = <T>(work: () => Promise<T>): Promise<T> =>
		db.transaction('rw', libraryTables(db), async () => {
			if ((await db.syncState.get(connectionId)) === undefined) {
				throw new UnboundConnectionError(connectionId);
			}
			return work();
		});

	return {
		cursor: async () => (await db.syncState.get(connectionId))?.cursor,

		noteById: async (id) => {
			const note = await ownNote(db, id);
			return note === undefined ? undefined : toSyncNote(note);
		},

		noteByPath: async (path) => {
			const notes = await db.notes
				.where('[connectionId+path]')
				.equals([LIBRARY, path])
				.toArray();
			// A passage made at a name a tombstone still holds: the live one is
			// the answer. Handing back the tombstone would have a file arriving
			// at that path written into a row its queued delete is about to purge.
			const note = notes.find(isLive) ?? notes[0];
			return note === undefined ? undefined : toSyncNote(note);
		},

		noteByRemoteId: async (remoteId) => {
			const notes = await db.notes.where('remoteId').equals(remoteId).toArray();
			const note = notes.find((each) => each.connectionId === LIBRARY);
			return note === undefined ? undefined : toSyncNote(note);
		},

		allNotes: async () => (await notesOf(db)).map(toSyncNote),

		notesUnder: async (folderPath) => (await notesWithin(db, folderPath)).map(toSyncNote),

		folderByRemoteId: async (remoteId) => {
			const folder = (await foldersOf(db)).find((each) => each.remoteId === remoteId);
			return folder === undefined ? undefined : toSyncFolder(folder);
		},

		folderByPath: async (path) => {
			const folder = await db.folders.get([LIBRARY, path]);
			return folder === undefined ? undefined : toSyncFolder(folder);
		},

		foldersWithRemote: async () =>
			(await foldersOf(db))
				.filter((folder) => folder.remoteId !== undefined)
				.map(toSyncFolder),

		unreadable: async () => (await db.syncState.get(connectionId))?.unreadable ?? [],

		fileById: async (id) => {
			const file = await ownFile(db, id);
			return file === undefined ? undefined : toSyncFile(file);
		},

		fileByRemoteId: async (remoteId) => {
			const file = await db.files
				.where('[connectionId+remoteId]')
				.equals([LIBRARY, remoteId])
				.first();
			return file === undefined ? undefined : toSyncFile(file);
		},

		allFiles: async () => (await filesOf(db)).map(toSyncFile),

		filesUnder: async (folderPath) =>
			(await filesOf(db)).filter((file) => isWithin(file.path, folderPath)).map(toSyncFile),

		fileBytes: (id) =>
			// One read of the two, so the bytes are judged against the row they
			// were read beside.
			db.transaction('r', db.files, db.fileBytes, async () => {
				const file = await ownFile(db, id);
				const held = await db.fileBytes.get(fileKey(id));
				if (file === undefined || held === undefined || !heldBytesAreCurrent(file, held)) {
					return undefined;
				}
				return new Uint8Array(held.bytes);
			}),

		applyChanges: async (batch: PullBatch) => {
			const read = await readAll(batch.changes);
			await inTransaction(async () => {
				// One after another, in the order given: the engine decided each
				// change against the store as the ones before it left it.
				await batch.changes.reduce<Promise<void>>(async (pending, change) => {
					await pending;
					await applyChange(db, change, read, connectionId, now);
				}, Promise.resolve());

				if (batch.cursor === undefined) return;
				await db.syncState.update(connectionId, { cursor: batch.cursor });
			});
		},

		pendingOps: async () => (await opsOf(db)).map(toSyncOp).sort((a, b) => a.seq - b.seq),

		opBySeq: async (seq) => {
			const op = await db.opQueue.get(seq);
			return op?.connectionId === LIBRARY ? toSyncOp(op) : undefined;
		},

		completeOp: (seq, outcome) =>
			inTransaction(async () => {
				// Gone is not an error: a change the user made while the op was in
				// flight withdrew it. See `settle`.
				const op = await queuedOp(db, seq);
				await settle(db, seq, outcome, op, now);
				if (op !== undefined) await db.opQueue.delete(seq);
			}),

		failOp: (seq, error) =>
			inTransaction(async () => {
				const op = await queuedOp(db, seq);
				// Withdrawn while it was failing: there is nothing left to retry.
				if (op === undefined) return;
				// From none where a damaged row has lost its count (`toSyncOp`).
				const attempts = Number.isFinite(op.attempts) ? op.attempts : 0;
				await db.opQueue.put({ ...op, attempts: attempts + 1, lastError: error });
			}),

		resolveConflict: (seq, resolution) =>
			inTransaction(async () => {
				// Not required to be there: the user can delete the passage while
				// its write is at the network, which withdraws the write. The
				// conflict still lands, and makes no copy for a tombstone.
				await queuedOp(db, seq);
				await applyConflict(db, resolution, now);
				await db.opQueue.delete(seq);
			}),
	};
};
