import { ancestorPaths, foldName, isWithin, parentPath, pathSegments } from '@skysa/storage';
import type { NewSyncOp } from '@skysa/sync';
import Dexie, { type PromiseExtended } from 'dexie';

import {
	type FileRecord,
	LOCAL_CONNECTION_ID,
	type MemoriamDatabase,
	type NoteRecord,
	type OpQueueRecord,
} from './db.js';
import { rowsOf } from './rows.js';
import { isTombstone } from './rowStates.js';

// docs/ARCHITECTURE.md#push-queue-rules
type QueueDb = Pick<MemoriamDatabase, 'opQueue' | 'syncState'>;

/**
 * Failures in a row before an op is left alone and the sync says `blocked`.
 * Enough that an outage has to outlast the scheduler's backoff on its climb to
 * its cap before an op is given up on.
 */
export const MAX_OP_ATTEMPTS = 8;

// docs/ARCHITECTURE.md#dexie-transactions
type Queued = PromiseExtended<void>;

/** Whether the library is bound to a connection, and so owed anything. */
export const isBound = (db: Pick<MemoriamDatabase, 'syncState'>): PromiseExtended<boolean> =>
	db.syncState.count().then((count) => count > 0);

export const pendingOpCount = (
	db: Pick<MemoriamDatabase, 'opQueue'>,
	connectionId: string = LOCAL_CONNECTION_ID
): PromiseExtended<number> => rowsOf(db.opQueue, connectionId).count();

export const opsFor = (
	db: QueueDb,
	note: Pick<NoteRecord, 'connectionId' | 'id'>
): PromiseExtended<OpQueueRecord[]> =>
	db.opQueue
		.where('noteId')
		.equals(note.id)
		.filter((op) => op.connectionId === note.connectionId)
		.toArray();

const seqsOf = (ops: readonly OpQueueRecord[]): number[] =>
	ops.flatMap((op) => (op.seq === undefined ? [] : [op.seq]));

const atPath = (
	db: QueueDb,
	connectionId: string,
	path: string
): PromiseExtended<OpQueueRecord[]> =>
	db.opQueue
		.where('path')
		.equals(path)
		.filter((op) => op.connectionId === connectionId)
		.toArray();

const nothing = (): Queued => Dexie.Promise.resolve();

const add = (db: QueueDb, op: NewSyncOp & Pick<OpQueueRecord, 'connectionId' | 'lazy'>): Queued =>
	isBound(db).then((bound) =>
		bound
			? db.opQueue.add({ attempts: 0, queuedAt: Date.now(), ...op }).then(() => undefined)
			: undefined
	);

/** When a write is to be sent: soon after it was made, or with the next sync. */
export type Timing = 'soon' | 'lazy';

/**
 * The passage's file has changed. One queued write is enough, however many
 * changes land before it runs, and it is lazy only while every one of them
 * was. `except` is an op that is finishing, which does not count as still
 * queued.
 */
export const queueWrite = (
	db: QueueDb,
	note: NoteRecord,
	except?: number,
	timing: Timing = 'soon'
): Queued => {
	if (isTombstone(note)) return nothing();
	return opsFor(db, note).then((ops) => {
		const queued = ops.filter((op) => op.op === 'write' && op.seq !== except);
		const lazy = timing === 'lazy';
		if (queued.length > 0 && (lazy || queued.some((op) => op.lazy !== true))) {
			return undefined;
		}
		return db.opQueue.bulkDelete(seqsOf(queued)).then(() =>
			add(db, {
				connectionId: note.connectionId,
				op: 'write',
				noteId: note.id,
				path: note.path,
				...(lazy ? { lazy: true as const } : {}),
			})
		);
	});
};

/** A pass, or the day's practice, has changed the file: sent with the next sync. */
export const queuePracticeWrite = (db: QueueDb, note: NoteRecord): Queued =>
	queueWrite(db, note, undefined, 'lazy');

/**
 * The passage is now at `note.path`, having been at `from`. Replaces any move
 * already queued for it, keeping that move's origin: the file is still
 * wherever the first move would have taken it from.
 */
export const queueMove = (db: QueueDb, note: NoteRecord, from: string): Queued =>
	opsFor(db, note).then((ops) => {
		const moves = ops.filter((op) => op.op === 'move');
		if (moves.length === 1 && moves[0]?.targetPath === note.path) return undefined;
		const origin = moves[0]?.path ?? from;
		const owed = note.remoteId !== undefined && origin !== note.path;
		return db.opQueue.bulkDelete(seqsOf(moves)).then(() =>
			owed
				? add(db, {
						connectionId: note.connectionId,
						op: 'move',
						noteId: note.id,
						path: origin,
						targetPath: note.path,
					})
				: undefined
		);
	});

/**
 * The passage is deleted. Any write still queued for it is withdrawn first: a
 * passage made and deleted before either op was sent would otherwise have its
 * file created, and another device's passage of the same name bind to that
 * file and go with the delete behind it (skysa-notes' two-browser soak found
 * it). A write already at the network is withdrawn from the queue only, and
 * the `remoteId` it records on the row is what this delete needs.
 */
export const queueDelete = (db: QueueDb, note: NoteRecord): Queued =>
	opsFor(db, note)
		.then((queued) => db.opQueue.bulkDelete(seqsOf(queued.filter((op) => op.op === 'write'))))
		.then(() =>
			add(db, {
				connectionId: note.connectionId,
				op: 'delete',
				noteId: note.id,
				path: note.path,
			})
		);

/**
 * A deleted passage is the user's again. A delete still queued is withdrawn —
 * if it was already on its way, the file is gone and the write makes it again —
 * and the passage is owed a write either way.
 */
export const queueRestore = (db: QueueDb, note: NoteRecord): Queued =>
	opsFor(db, note)
		.then((ops) => db.opQueue.bulkDelete(seqsOf(ops.filter((op) => op.op === 'delete'))))
		.then(() => queueWrite(db, note));

/**
 * A collection that has to exist on the remote even with nothing in it yet.
 * An `rmdir` queued for this path or one above it is withdrawn: the directory
 * it would remove is the one this needs, or holds it.
 */
export const queueMkdir = (db: QueueDb, connectionId: string, path: string): Queued =>
	db.opQueue
		.where('path')
		.anyOf([path, ...ancestorPaths(path)])
		.filter((op) => op.connectionId === connectionId && op.op === 'rmdir')
		.toArray()
		.then((stale) =>
			db.opQueue
				.bulkDelete(seqsOf(stale))
				.then(() => atPath(db, connectionId, path))
				.then((queued) =>
					queued.some((op) => op.op === 'mkdir')
						? undefined
						: add(db, { connectionId, op: 'mkdir', path })
				)
		);

/**
 * A collection gone from this device before its `mkdir` was sent. Withdrawn,
 * with everything under it: sent, it would make a directory nothing here will
 * ever remove, and the next pull would make the collection again, empty.
 */
export const withdrawMkdirs = (db: QueueDb, connectionId: string, path: string): Queued =>
	rowsOf(db.opQueue, connectionId)
		.filter((op) => op.op === 'mkdir' && isWithin(op.path, path))
		.toArray()
		.then((inside) => db.opQueue.bulkDelete(seqsOf(inside)))
		.then(() => undefined);

/**
 * A collection removed from this device, whose directory the remote still has
 * — deleted, or left behind by a rename. Queued after the ops that empty it,
 * and with the folder's `remoteId` as it was: the row is gone, so nothing else
 * can say which directory this is about. Nothing for a collection the remote
 * never had.
 */
export const queueRmdir = (
	db: QueueDb,
	connectionId: string,
	path: string,
	remoteId: string | undefined
): Queued =>
	remoteId === undefined
		? nothing()
		: atPath(db, connectionId, path).then((queued) =>
				queued.some((op) => op.op === 'rmdir' && op.remoteId === remoteId)
					? undefined
					: add(db, { connectionId, op: 'rmdir', path, remoteId })
			);

/** The ops queued for one file, as `opsFor` for a passage. */
export const opsForFile = (
	db: QueueDb,
	file: Pick<FileRecord, 'connectionId' | 'id'>
): PromiseExtended<OpQueueRecord[]> =>
	db.opQueue
		.where('fileId')
		.equals(file.id)
		.filter((op) => op.connectionId === file.connectionId)
		.toArray();

/**
 * A file beside the passages, carried to `file.path` by a collection's rename,
 * having been at `from`. `queueMove`'s rules: an earlier move is replaced and
 * its origin kept, and one already going there is left where it stands.
 * Nothing here makes a file, so every one has a `remoteId`; one without is
 * left alone.
 */
export const queueMoveFile = (db: QueueDb, file: FileRecord, from: string): Queued =>
	opsForFile(db, file).then((ops) => {
		if (file.remoteId === undefined) return undefined;
		const moves = ops.filter((op) => op.op === 'move-file');
		if (moves.length === 1 && moves[0]?.targetPath === file.path) return undefined;
		const origin = moves[0]?.path ?? from;
		return db.opQueue.bulkDelete(seqsOf(moves)).then(() =>
			origin === file.path
				? undefined
				: add(db, {
						connectionId: file.connectionId,
						op: 'move-file',
						fileId: file.id,
						path: origin,
						targetPath: file.path,
					})
		);
	});

/** What a library owes the remote at once: collections to make, passages to write. */
export interface Owed {
	readonly folders: readonly string[];
	readonly notes: readonly NoteRecord[];
}

interface InCollection {
	readonly collection: readonly string[];
	readonly rank: number;
	readonly queue: () => Queued;
}

const collectionOf = (path: string): string[] => pathSegments(path).map(foldName);

const preOrder = (a: readonly string[], b: readonly string[]): number => {
	const [name, ...insideA] = a;
	const [other, ...insideB] = b;
	if (name === undefined || other === undefined) return a.length - b.length;
	return name.localeCompare(other) || preOrder(insideA, insideB);
};

/**
 * What a whole library owes the remote, queued collection by collection: the
 * passages a backup brought in, or the library a bind owes its connection. The
 * passages in no collection first, then each collection in turn — its `mkdir`,
 * then the writes of the passages directly in it — and the collections inside
 * it after it. So another device fills in a collection at a time, rather than
 * showing every one of them empty long before the first passage arrives.
 */
export const queueByNotebook = (db: QueueDb, connectionId: string, owed: Owed): Queued =>
	[
		...owed.folders.map((path): InCollection => ({
			collection: collectionOf(path),
			rank: 0,
			queue: () => queueMkdir(db, connectionId, path),
		})),
		...owed.notes.map((note): InCollection => ({
			collection: collectionOf(parentPath(note.path)),
			rank: 1,
			queue: () => queueWrite(db, note),
		})),
	]
		.sort((a, b) => preOrder(a.collection, b.collection) || a.rank - b.rank)
		.reduce<Queued>((queued, next) => queued.then(next.queue), nothing());
