import { isWithin, normalizePath, parentPath, ROOT } from '@skysa/storage';
import type { NewSyncOp } from '@skysa/sync';

import type { FileKey, FileRecord, FolderRecord, NoteRecord, OpQueueRecord } from '../store/db.js';
import { opsFor, opsForFile } from '../store/queue.js';
import { rowsOf } from '../store/rows.js';
import { cachedAs, heldBytesAreCurrent, LIBRARY, type Scope } from './storeRecords.js';

/**
 * The library's rows, for one connection's store (docs/ARCHITECTURE.md#sync).
 * Every row stays under `LOCAL_CONNECTION_ID`. The connection is only which
 * binding a write is still allowed for, and that check is the store's own.
 */

export const notesOf = (scope: Scope): Promise<NoteRecord[]> =>
	rowsOf(scope.notes, LIBRARY).toArray();

/**
 * The library's passages at or beneath `folderPath`, tombstones included,
 * read by the `[connectionId+path]` index: only those rows, not every
 * passage's with its words. The engine asks once or more for every
 * passage a round names (`displaceOccupant`), so a whole-table read cost a
 * round the passages it moved times the passages held: minutes, on a
 * phone, after a collection moved on another device. Paths are compared
 * as `noteByPath` compares them, as stored. Everything beneath `a/b` sorts
 * from `a/b/` up to `a/b0`, `0` being the character after `/`; `a/b 2`
 * and `a/b.md` sort before it, `a/bc` after. Sorted by id, as the
 * whole-table read gave them, so nothing the engine decides from the
 * order moves. The root is every passage.
 */
export const notesWithin = async (scope: Scope, folderPath: string): Promise<NoteRecord[]> => {
	const folder = normalizePath(folderPath);
	if (folder === ROOT) return notesOf(scope);
	const byPath = scope.notes.where('[connectionId+path]');
	const [at, beneath] = await Promise.all([
		byPath.equals([LIBRARY, folder]).toArray(),
		byPath.between([LIBRARY, `${folder}/`], [LIBRARY, `${folder}0`], true, false).toArray(),
	]);
	return [...at, ...beneath].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
};

export const foldersOf = (scope: Scope): Promise<FolderRecord[]> =>
	rowsOf(scope.folders, LIBRARY).toArray();

export const opsOf = (scope: Scope): Promise<OpQueueRecord[]> =>
	rowsOf(scope.opQueue, LIBRARY).toArray();

export const filesOf = (scope: Scope): Promise<FileRecord[]> =>
	rowsOf(scope.files, LIBRARY).toArray();

export const fileKey = (id: string): FileKey => [LIBRARY, id];

export const ownFile = (scope: Scope, id: string): Promise<FileRecord | undefined> =>
	scope.files.get(fileKey(id));

/** A row and whatever is held for it, together. */
const dropFile = async (scope: Scope, id: string): Promise<void> => {
	await scope.files.delete(fileKey(id));
	await scope.fileBytes.delete(fileKey(id));
};

export const fileOpsOf = (scope: Scope, fileId: string): Promise<OpQueueRecord[]> =>
	opsForFile(scope, { connectionId: LIBRARY, id: fileId });

export const withdraw = (scope: Scope, ops: readonly OpQueueRecord[]) =>
	scope.opQueue.bulkDelete(ops.flatMap((op) => (op.seq === undefined ? [] : [op.seq])));

/** The same, and the ops queued for it: there is nothing left to send or move. */
export const forgetFile = async (scope: Scope, id: string): Promise<void> => {
	await dropFile(scope, id);
	const owed = await fileOpsOf(scope, id);
	await withdraw(
		scope,
		owed.filter((op) => op.op === 'upload' || op.op === 'move-file')
	);
};

/**
 * A bound row a pull is about to take or cut loose. An upload that copies
 * its file (`copyOf`) would read the bytes from the remote, which has just
 * said the file is gone — so whatever this device holds of them goes to
 * each copy, held until it is sent, and the copy no longer reads anything.
 */
export const handOver = async (scope: Scope, file: FileRecord): Promise<void> => {
	const held = await scope.fileBytes.get(fileKey(file.id));
	if (held === undefined || !heldBytesAreCurrent(file, held) || file.remoteId === undefined)
		return;
	const { version: _version, ...bytes } = held;
	const copies = (await opsOf(scope)).filter(
		(op) => op.op === 'upload' && op.copyOf === file.remoteId
	);
	await scope.fileBytes.bulkPut(
		copies.flatMap((op) =>
			op.fileId === undefined ? [] : [{ ...bytes, id: op.fileId, pinned: 1 as const }]
		)
	);
	await scope.opQueue.bulkPut(copies.map(({ copyOf: _copyOf, ...op }) => op));
};

/** A row is another's file, which only an engine that has lost track makes. */
export const refuseTwin = async (scope: Scope, fileId: string, remoteId: string) => {
	const twin = await scope.files
		.where('[connectionId+remoteId]')
		.equals([LIBRARY, remoteId])
		.filter((each) => each.id !== fileId)
		.first();
	if (twin !== undefined) throw new Error(`File ${remoteId} is ${twin.id}'s already`);
};

/** A queued `move-file`'s origin, pointed at where the remote says the file is. */
export const fileOriginIsNow = async (scope: Scope, fileId: string, at: string): Promise<void> => {
	const ops = await fileOpsOf(scope, fileId);
	await scope.opQueue.bulkPut(
		ops.filter((op) => op.op === 'move-file').map((op) => ({ ...op, path: at }))
	);
};

/** One file's queued ops, after it as it moves. */
export const rebaseFileOps = async (scope: Scope, fileId: string, from: string, to: string) => {
	const ops = await fileOpsOf(scope, fileId);
	await scope.opQueue.bulkPut(
		ops.map((op) => ({
			...op,
			path: op.path === from ? to : op.path,
			...(op.targetPath === from ? { targetPath: to } : {}),
		}))
	);
};

/** The library's row with this id, or nothing. */
export const ownNote = (scope: Scope, id: string): Promise<NoteRecord | undefined> =>
	scope.notes.get([LIBRARY, id]);

export const requireNote = async (scope: Scope, id: string): Promise<NoteRecord> => {
	const note = await ownNote(scope, id);
	if (note === undefined) throw new Error(`No note with id ${id}`);
	return note;
};

export const ensureFolderChain = async (
	scope: Scope,
	path: string,
	now: () => number
): Promise<void> => {
	if (path === ROOT) return;
	if ((await scope.folders.get([LIBRARY, path])) !== undefined) return;
	await ensureFolderChain(scope, parentPath(path), now);
	await scope.folders.put({ connectionId: LIBRARY, path, createdAt: now() });
};

export const queue = async (scope: Scope, op: NewSyncOp, now: () => number): Promise<void> => {
	await scope.opQueue.add({ connectionId: LIBRARY, attempts: 0, queuedAt: now(), ...op });
};

/** One passage's queued ops. */
export const noteOpsOf = (scope: Scope, noteId: string): Promise<OpQueueRecord[]> =>
	opsFor(scope, { connectionId: LIBRARY, id: noteId });

/**
 * Point a queued rename's *origin* at where the pull says the passage's file
 * is. The origin is where the file was when the user renamed it, and a pull
 * that carries the remote's own path for it has just said it is somewhere
 * else. The target is left as it is: it is the name the user chose.
 */
export const originIsNow = async (scope: Scope, noteId: string, at: string): Promise<void> => {
	const ops = await noteOpsOf(scope, noteId);
	await scope.opQueue.bulkPut(
		ops.filter((op) => op.op === 'move').map((op) => ({ ...op, path: at }))
	);
};

/** Point one passage's queued ops at where it has just been moved to. */
export const rebaseOwnOps = async (scope: Scope, noteId: string, from: string, to: string) => {
	const ops = await noteOpsOf(scope, noteId);
	await scope.opQueue.bulkPut(
		ops.map((op) => ({
			...op,
			path: op.path === from ? to : op.path,
			...(op.targetPath === from ? { targetPath: to } : {}),
		}))
	);
};

/**
 * The ids, first among `ops` of `kind` per item, whose queued rename says
 * the item is somewhere other than under `path` (or `was`, the directory's
 * other spelling where the batch moved it).
 */
export const movedOut = async (
	scope: Scope,
	kind: 'move' | 'move-file',
	idOf: (op: OpQueueRecord) => string | undefined,
	path: string,
	was: string | undefined
): Promise<string[]> => {
	const first = [...(await opsOf(scope))]
		.sort((one, two) => (one.seq ?? 0) - (two.seq ?? 0))
		.reduce<Map<string, string>>((map, op) => {
			const id = idOf(op);
			return op.op !== kind || id === undefined || map.has(id) ? map : map.set(id, op.path);
		}, new Map());
	return [...first]
		.filter(([, from]) => !isWithin(from, path) && (was === undefined || !isWithin(from, was)))
		.map(([id]) => id);
};

/** The op, or `undefined` if it has been withdrawn. */
export const queuedOp = async (scope: Scope, seq: number): Promise<OpQueueRecord | undefined> => {
	const op = await scope.opQueue.get(seq);
	if (op !== undefined && op.connectionId !== LIBRARY) {
		throw new Error(`Queued op ${String(seq)} is not the library's`);
	}
	return op;
};

/** Bytes that were held, kept as the remote version's now that it has them. */
export const releaseBytes = async (scope: Scope, id: string, version: string): Promise<void> => {
	const held = await scope.fileBytes.get(fileKey(id));
	if (held === undefined) return;
	await scope.fileBytes.put(cachedAs(held, version));
};
