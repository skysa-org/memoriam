import { sanitizeFolderName } from '@memoriam/core';
import {
	ancestorPaths,
	foldName,
	isWithin,
	normalizePath,
	parentPath,
	rebasePath,
	ROOT,
} from '@skysa/storage';

import { t } from '../i18n/t.js';
import {
	type ConnectionScope,
	type FolderRecord,
	LOCAL_CONNECTION_ID,
	type MemoriamDatabase,
	type NoteRecord,
} from './db.js';
import { buryOrDrop, restorePassages } from './passages.js';
import { queueMkdir, queueMove, queueMoveFile, queueRmdir, withdrawMkdirs } from './queue.js';
import { rowsOf } from './rows.js';
import { isLive } from './rowStates.js';
import { writerTables } from './scopes.js';

/**
 * What naming a collection came to (docs/ARCHITECTURE.md#dexie-transactions).
 */
export type Named =
	Readonly<{ ok: true; path: string }> | Readonly<{ ok: false; reason: 'exists'; path: string }>;

const collectionPath = (name: string): string =>
	sanitizeFolderName(name, t('library.unnamedCollection'));

const takenPaths = async (db: MemoriamDatabase, connectionId: string): Promise<string[]> => {
	const folders = await rowsOf(db.folders, connectionId).toArray();
	const notes = (await rowsOf(db.notes, connectionId).toArray()).filter(isLive);
	return [
		...folders.map((folder) => folder.path),
		...notes.map((note) => parentPath(note.path)).filter((path) => path !== ROOT),
	];
};

const takenBy = (paths: readonly string[], path: string): string | undefined =>
	paths.find((each) => foldName(each) === foldName(path));

const outermostFirst = (a: string, b: string): number => a.split('/').length - b.split('/').length;

const queueMkdirs = (db: MemoriamDatabase, connectionId: string, paths: readonly string[]) =>
	[...paths].sort(outermostFirst).reduce<Promise<void>>(async (pending, path) => {
		await pending;
		await queueMkdir(db, connectionId, path);
	}, Promise.resolve());

const queueRmdirs = (
	db: MemoriamDatabase,
	connectionId: string,
	folders: readonly FolderRecord[]
) =>
	[...folders]
		.sort((a, b) => outermostFirst(a.path, b.path))
		.reduce<Promise<void>>(async (pending, folder) => {
			await pending;
			await queueRmdir(db, connectionId, folder.path, folder.remoteId);
		}, Promise.resolve());

/**
 * A row for each of `paths` and each collection above them, where there is none
 * yet; answers the paths it made, whose `mkdir` the caller owes. For a writer
 * already in a transaction over `writerTables`.
 */
export const addCollections = async (
	db: MemoriamDatabase,
	paths: readonly string[],
	connectionId: string,
	now: number
): Promise<string[]> => {
	const wanted = [
		...new Set(paths.flatMap((path) => [...ancestorPaths(path), normalizePath(path)])),
	].filter((each) => each !== ROOT);
	const have = await db.folders.bulkGet(wanted.map((each) => [connectionId, each]));
	const missing = wanted.filter((_, at) => have[at] === undefined);
	await db.folders.bulkAdd(missing.map((each) => ({ connectionId, path: each, createdAt: now })));
	return missing;
};

/** `addCollections`, and the `mkdir` of each collection it made. */
export const ensureCollections = async (
	db: MemoriamDatabase,
	paths: readonly string[],
	connectionId: string,
	now: number
): Promise<void> => {
	await queueMkdirs(db, connectionId, await addCollections(db, paths, connectionId, now));
};

export const createCollection = (
	db: MemoriamDatabase,
	name: string,
	{ connectionId = LOCAL_CONNECTION_ID }: ConnectionScope = {},
	now: number = Date.now()
): Promise<Named> =>
	db.transaction('rw', writerTables(db), async () => {
		const path = collectionPath(name);
		const existing = takenBy(await takenPaths(db, connectionId), path);
		if (existing !== undefined) return { ok: false, reason: 'exists', path: existing } as const;
		await ensureCollections(db, [path], connectionId, now);
		return { ok: true, path } as const;
	});

/**
 * Give a collection a new name, and move every passage in it there. Only the
 * paths change: a passage's file says nothing of where it is, so neither its
 * text nor its `updated` moves, and it is no more owed a write than it was.
 * Tombstones move too, as skysa-notes' do: one can still be restored.
 *
 * The files sync keeps beside the passages move with them, ahead of them, as
 * the collection's own: left behind, they would hold the old directory open.
 */
export const renameCollection = (
	db: MemoriamDatabase,
	from: string,
	name: string,
	{ connectionId = LOCAL_CONNECTION_ID }: ConnectionScope = {}
): Promise<Named> =>
	db.transaction('rw', writerTables(db), async () => {
		const to = collectionPath(name);
		if (to === from) return { ok: true, path: to } as const;
		const others = (await takenPaths(db, connectionId)).filter((path) => !isWithin(path, from));
		const existing = takenBy(others, to);
		if (existing !== undefined) return { ok: false, reason: 'exists', path: existing } as const;

		const leaving = (await rowsOf(db.folders, connectionId).toArray()).filter((folder) =>
			isWithin(folder.path, from)
		);
		const notes = (await rowsOf(db.notes, connectionId).toArray())
			.filter((note) => isWithin(note.path, from))
			.sort((a, b) => a.path.localeCompare(b.path));
		const files = (await rowsOf(db.files, connectionId).toArray()).filter((file) =>
			isWithin(file.path, from)
		);
		await db.folders.bulkDelete(leaving.map((folder) => [connectionId, folder.path]));
		const arrived = leaving.map(({ remoteId: _remoteId, ...folder }) => ({
			...folder,
			path: rebasePath(folder.path, from, to),
		}));
		await db.folders.bulkPut(arrived);
		await queueMkdirs(
			db,
			connectionId,
			arrived.map((folder) => folder.path)
		);

		const carried = files.map((file) => ({ ...file, path: rebasePath(file.path, from, to) }));
		await db.files.bulkPut(carried);
		await carried.reduce<Promise<void>>(async (pending, file, at) => {
			await pending;
			await queueMoveFile(db, file, files[at]?.path ?? file.path);
		}, Promise.resolve());

		const moved = notes.map((note) => ({ ...note, path: rebasePath(note.path, from, to) }));
		await db.notes.bulkPut(moved);
		await moved.reduce<Promise<void>>(async (pending, note, at) => {
			await pending;
			await queueMove(db, note, notes[at]?.path ?? note.path);
		}, Promise.resolve());

		await withdrawMkdirs(db, connectionId, from);
		await queueRmdirs(db, connectionId, leaving);
		return { ok: true, path: to } as const;
	});

/** What deleting a collection took, for its undo to put back. */
export interface RemovedCollection {
	readonly path: string;
	readonly folders: readonly FolderRecord[];
	readonly passages: readonly NoteRecord[];
}

/**
 * Delete a collection and every passage in it. Undone by `restoreCollection`.
 *
 * Only the passages. A file sync keeps beside them (§10, "Files beside
 * passages") is the user's, and nothing here shows it, so nothing here deletes
 * it: its directory stays on the remote while it holds one, and the engine
 * leaves a directory that holds a file standing.
 */
export const deleteCollection = (
	db: MemoriamDatabase,
	path: string,
	{ connectionId = LOCAL_CONNECTION_ID }: ConnectionScope = {}
): Promise<RemovedCollection> =>
	db.transaction('rw', writerTables(db), async () => {
		const folders = (await rowsOf(db.folders, connectionId).toArray()).filter((folder) =>
			isWithin(folder.path, path)
		);
		const passages = (await rowsOf(db.notes, connectionId).toArray())
			.filter(isLive)
			.filter((note) => isWithin(note.path, path));
		await db.folders.bulkDelete(folders.map((folder) => [connectionId, folder.path]));
		await buryOrDrop(db, passages);
		await withdrawMkdirs(db, connectionId, path);
		await queueRmdirs(db, connectionId, folders);
		return { path, folders, passages };
	});

/**
 * Put back what `deleteCollection` took. A collection made under the same name
 * in the meantime takes the passages in with its own; one of them whose name is
 * taken there now is given the next free one, as anything added is.
 */
export const restoreCollection = (
	db: MemoriamDatabase,
	removed: RemovedCollection
): Promise<void> =>
	db.transaction('rw', writerTables(db), async () => {
		const existing = await db.folders.bulkGet(
			removed.folders.map((folder) => [folder.connectionId, folder.path])
		);
		const back = removed.folders
			.filter((_, at) => existing[at] === undefined)
			.map(({ remoteId: _remoteId, ...folder }) => folder);
		await db.folders.bulkAdd(back);
		await queueMkdirs(
			db,
			removed.folders[0]?.connectionId ?? LOCAL_CONNECTION_ID,
			back.map((folder) => folder.path)
		);
		await restorePassages(db, removed.passages);
	});
