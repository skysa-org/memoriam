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
 * The library is no longer bound to the connection this store was made for
 * (docs/ARCHITECTURE.md#sync).
 */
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
				const op = await queuedOp(db, seq);
				await settle(db, seq, outcome, op, now);
				if (op !== undefined) await db.opQueue.delete(seq);
			}),

		failOp: (seq, error) =>
			inTransaction(async () => {
				const op = await queuedOp(db, seq);
				if (op === undefined) return;
				const attempts = Number.isFinite(op.attempts) ? op.attempts : 0;
				await db.opQueue.put({ ...op, attempts: attempts + 1, lastError: error });
			}),

		resolveConflict: (seq, resolution) =>
			inTransaction(async () => {
				await queuedOp(db, seq);
				await applyConflict(db, resolution, now);
				await db.opQueue.delete(seq);
			}),
	};
};
