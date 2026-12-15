import { conflictContent, type ParsedPassageFile, parsePassageFile } from '@memoriam/core';
import { basename, isWithin, normalizePath, parentPath, rebasePath, ROOT } from '@skysa/storage';
import {
	type ConflictResolution,
	isFileChange,
	type PullChange,
	type UnreadableFile,
} from '@skysa/sync';

import { noteKey, type SyncStateRecord } from '../store/db.js';
import { pulledRow } from '../store/passages.js';
import { isTombstone } from '../store/rowStates.js';
import { eachInSlices } from '../store/slices.js';
import {
	ensureFolderChain,
	fileKey,
	fileOpsOf,
	fileOriginIsNow,
	filesOf,
	foldersOf,
	forgetFile,
	handOver,
	movedOut,
	noteOpsOf,
	notesOf,
	notesWithin,
	opsOf,
	originIsNow,
	ownFile,
	ownNote,
	queue,
	rebaseFileOps,
	rebaseOwnOps,
	releaseBytes,
	requireNote,
	withdraw,
} from './storeLibrary.js';
import {
	heldBytesAreCurrent,
	isDirty,
	LIBRARY,
	type Scope,
	syncedHashOf,
	withoutRemote,
} from './storeRecords.js';

/**
 * Applying one pull's changes to the library (docs/ARCHITECTURE.md#sync).
 * A change is refused where the row no longer is what the engine decided
 * against, so the batch rolls back with its cursor and a pass is never
 * written over.
 */

type ListedFile = NonNullable<SyncStateRecord['unreadable']>[number];

const sameFile = (one: ListedFile, two: ListedFile | undefined): boolean =>
	one.remoteId === two?.remoteId &&
	one.path === two.path &&
	(one.movedAside ?? []).length === (two.movedAside ?? []).length &&
	(one.movedAside ?? []).every((path, at) => path === two.movedAside?.[at]);

const listed = (file: UnreadableFile): ListedFile => ({
	remoteId: file.remoteId,
	path: file.path,
	...(file.movedAside === undefined ? {} : { movedAside: [...file.movedAside] }),
});

/** Every file a pull brings in whole, read before its transaction opens, by its change. */
type Read = ReadonlyMap<PullChange, ParsedPassageFile>;

/** What a change brings in whole: an upsert's file, or a merge. */
const broughtIn = (change: PullChange): { path: string; content: string } | undefined =>
	change.kind === 'upsert-note' || change.kind === 'merge-note' ? change : undefined;

const readFor = (read: Read, change: PullChange): ParsedPassageFile => {
	const parsed = read.get(change);
	if (parsed === undefined) throw new Error('A file reached the store without being read');
	return parsed;
};

/**
 * Every pulled file read, before the transaction opens and a slice at a
 * time (`store/slices.ts`). A read is most of what a passage costs to apply:
 * read in the transaction, a first pull of a few thousand held every other
 * reader off for as long as all of them took (skysa-notes #275).
 */
export const readAll = async (changes: readonly PullChange[]): Promise<Read> => {
	const read = new Map<PullChange, ParsedPassageFile>();
	await eachInSlices(changes, (change) => {
		const file = broughtIn(change);
		if (file === undefined) return;
		read.set(change, parsePassageFile(file.content, { filename: basename(file.path) }));
	});
	return read;
};

/** Rewrite the list of files that could not be read, where it changes. */
const relist = async (
	scope: Scope,
	connectionId: string,
	change: (files: readonly ListedFile[]) => ListedFile[]
): Promise<void> => {
	const state = await scope.syncState.get(connectionId);
	if (state === undefined) return;
	const { unreadable: before = [], ...rest } = state;
	const after = change(before);
	const same =
		after.length === before.length && after.every((file, at) => sameFile(file, before[at]));
	if (same) return;
	// Absent rather than empty, as the row was before it ever had one.
	await scope.syncState.put(after.length === 0 ? rest : { ...rest, unreadable: after });
};

export const applyConflict = async (
	scope: Scope,
	resolution: ConflictResolution,
	now: () => number
): Promise<void> => {
	const note = await requireNote(scope, resolution.noteId);
	// The remote takes the path it claims, which need not be where the local
	// passage was: one can be moved and edited between syncs.
	await ensureFolderChain(scope, parentPath(resolution.remote.path), now);
	await scope.notes.put({
		...pulledRow({
			id: note.id,
			connectionId: LIBRARY,
			path: resolution.remote.path,
			source: resolution.remoteContent,
			existing: note,
			now: now(),
		}),
		remoteId: resolution.remote.remoteId,
		remoteVersion: resolution.remote.version,
		syncedHash: resolution.remoteHash,
	});

	// The edit that lost is in the copy now, and the row holds the remote's
	// bytes. A queued write would put the old text straight back. A queued
	// move is the user's rename, and stays, from where the remote has it.
	const ops = await noteOpsOf(scope, resolution.noteId);
	await withdraw(
		scope,
		ops.filter((op) => op.op === 'write')
	);
	await originIsNow(scope, resolution.noteId, resolution.remote.path);

	// Deleted by the time the conflict lands: the delete wins, and the row is
	// written back for the queued delete to purge. A copy would be a new
	// passage holding the text the user just deleted.
	if (isTombstone(note)) return;

	// The copy is made from the passage as it stands, not as the engine read
	// it: a pass recorded while the engine was at the network is in it.
	const copyContent = conflictContent(note.source, resolution.copyId);
	// A fresh id is the engine's promise. Writing over whatever held it would
	// be losing a passage to save one.
	if ((await ownNote(scope, resolution.copyId)) !== undefined) {
		throw new Error(`The conflict copy's id ${resolution.copyId} is taken`);
	}
	await ensureFolderChain(scope, parentPath(resolution.copyPath), now);
	await scope.notes.add({
		...pulledRow({
			id: resolution.copyId,
			connectionId: LIBRARY,
			path: resolution.copyPath,
			source: copyContent,
			existing: undefined,
			now: now(),
		}),
		// The copy is the user's, and exists nowhere else yet.
		dirty: 1,
	});
	await queue(scope, { op: 'write', noteId: resolution.copyId, path: resolution.copyPath }, now);
};

/**
 * A merge (§10, "Merge before a conflict copy"): the passage takes the text
 * the engine merged from it and the remote's, and is bound to the remote's
 * file. Refused where the passage no longer holds what the merge was made
 * from — a pass recorded while the engine was at the network — so the batch
 * rolls back with its cursor and the next pull merges again from the
 * passage as it is. A pass is never written over.
 */
const applyMerge = async (
	scope: Scope,
	change: Extract<PullChange, { kind: 'merge-note' }>,
	read: Read,
	now: () => number
): Promise<void> => {
	const note = await ownNote(scope, change.id);
	if (note?.source !== change.base) {
		throw new Error(`Note ${change.id} changed after its merge was made`);
	}
	await ensureFolderChain(scope, parentPath(change.path), now);
	await scope.notes.put({
		...pulledRow({
			id: note.id,
			connectionId: LIBRARY,
			path: change.path,
			source: change.content,
			existing: note,
			now: now(),
			parsed: readFor(read, change),
		}),
		remoteId: change.remote.remoteId,
		remoteVersion: change.remote.version,
		syncedHash: change.syncedHash,
		// What the remote has not got yet is still owed.
		dirty: change.clean ? 0 : 1,
	});
	await rebaseOwnOps(scope, note.id, note.path, change.path);
	await originIsNow(scope, note.id, change.remote.path);
	const writes = (await noteOpsOf(scope, note.id)).filter((op) => op.op === 'write');
	if (change.clean) {
		await withdraw(scope, writes);
		return;
	}
	if (writes.length === 0)
		await queue(scope, { op: 'write', noteId: note.id, path: change.path }, now);
};

const moveFolder = async (
	scope: Scope,
	connectionId: string,
	from: string,
	to: string,
	remoteId?: string
) => {
	const folders = (await foldersOf(scope)).filter((folder) => isWithin(folder.path, from));
	await scope.folders.bulkDelete(folders.map((folder) => [LIBRARY, folder.path]));
	await scope.folders.bulkPut(
		folders.map((folder) => ({
			...folder,
			path: rebasePath(folder.path, from, to),
			...(folder.path === from && remoteId !== undefined ? { remoteId } : {}),
		}))
	);

	// Passages move with the collection even when dirty: the move is
	// metadata and cannot conflict with an edit to the words.
	const notes = await notesWithin(scope, from);
	await scope.notes.bulkPut(
		notes.map((note) => ({ ...note, path: rebasePath(note.path, from, to) }))
	);

	// And both halves of every op's address, or a queued move stays aimed at
	// a folder that no longer exists and strands the ordered queue behind it.
	const ops = await opsOf(scope);
	await scope.opQueue.bulkPut(
		ops
			.filter(
				(op) =>
					isWithin(op.path, from) ||
					(op.targetPath !== undefined && isWithin(op.targetPath, from))
			)
			.map((op) => ({
				...op,
				path: isWithin(op.path, from) ? rebasePath(op.path, from, to) : op.path,
				...(op.targetPath !== undefined && isWithin(op.targetPath, from)
					? { targetPath: rebasePath(op.targetPath, from, to) }
					: {}),
			}))
	);

	// Files, bound and pending: an id-only feed names none of them.
	const files = (await filesOf(scope)).filter((file) => isWithin(file.path, from));
	await scope.files.bulkPut(
		files.map((file) => ({ ...file, path: rebasePath(file.path, from, to) }))
	);

	await relist(scope, connectionId, (files) =>
		files.map((file) =>
			isWithin(file.path, from) ? { ...file, path: rebasePath(file.path, from, to) } : file
		)
	);
};

const deleteFolder = async (
	scope: Scope,
	connectionId: string,
	path: string,
	keep: readonly string[] = [],
	was?: string,
	keepFiles: readonly string[] = []
): Promise<void> => {
	// The app folder is not a collection, and every path is within it.
	if (normalizePath(path) === ROOT) return;
	// Before asking whether the folder is one we hold: the unreadable files
	// under it are gone with it either way.
	await relist(scope, connectionId, (files) =>
		files.filter((file) => !isWithin(file.path, path))
	);
	if ((await scope.folders.get([LIBRARY, path])) === undefined) return;

	const folders = (await foldersOf(scope)).filter((folder) => isWithin(folder.path, path));
	await scope.folders.bulkDelete(folders.map((folder) => [LIBRARY, folder.path]));

	// A clean passage goes with its collection. A dirty one is the user's
	// and exists nowhere else, so it stays, cut loose from the file that is
	// gone. One the engine spared, or whose queued rename says its file is
	// elsewhere, is left as it is, remote and all.
	const spared = new Set([
		...keep,
		...(await movedOut(scope, 'move', (op) => op.noteId, path, was)),
	]);
	const inside = (await notesOf(scope)).filter(
		(note) => isWithin(note.path, path) && !spared.has(note.id)
	);
	await scope.notes.bulkDelete(inside.filter((note) => !isDirty(note)).map(noteKey));
	await scope.notes.bulkPut(inside.filter(isDirty).map(withoutRemote));

	// A bound file goes, with its bytes, unless spared the same way. A
	// pending one stays: it exists nowhere else.
	const sparedFiles = new Set([
		...keepFiles,
		...(await movedOut(scope, 'move-file', (op) => op.fileId, path, was)),
	]);
	const goneFiles = (await filesOf(scope)).filter(
		(file) =>
			isWithin(file.path, path) && file.remoteId !== undefined && !sparedFiles.has(file.id)
	);
	await goneFiles.reduce<Promise<void>>(async (pending, file) => {
		await pending;
		await handOver(scope, file);
		await forgetFile(scope, file.id);
	}, Promise.resolve());
};

const upsertFile = async (
	scope: Scope,
	change: Extract<PullChange, { kind: 'upsert-file' }>,
	now: () => number
): Promise<void> => {
	// The user's word that it should go, said since the batch was decided:
	// passed over rather than refused, or a delete stuck at the network would
	// stop every pull that mentioned it.
	const ops = await opsOf(scope);
	const deleting = ops.some(
		(op) => op.op === 'delete-file' && op.remoteId === change.remote.remoteId
	);
	if (deleting) return;
	const existing = await ownFile(scope, change.fileId);
	const adoptable =
		existing?.remoteId === undefined &&
		existing?.path === change.path &&
		existing.size === (change.remote.size ?? 0);
	if (change.adopt === true && !adoptable) {
		throw new Error(`File ${change.fileId} is not one to adopt as that file`);
	}
	if (change.adopt !== true && existing !== undefined && existing.remoteId === undefined) {
		throw new Error(`File ${change.fileId} is pending, and only an adoption binds it`);
	}
	// Moved here and not yet there: the row stays where the user put it.
	const moving = ops.some((op) => op.op === 'move-file' && op.fileId === change.fileId);
	const path = moving && existing !== undefined ? existing.path : change.path;
	await ensureFolderChain(scope, parentPath(path), now);
	await scope.files.put({
		connectionId: LIBRARY,
		id: change.fileId,
		path,
		remoteId: change.remote.remoteId,
		remoteVersion: change.remote.version,
		size: change.remote.size ?? 0,
	});
	if (change.adopt === true) {
		await releaseBytes(scope, change.fileId, change.remote.version);
		const uploads = (await fileOpsOf(scope, change.fileId)).filter((op) => op.op === 'upload');
		await withdraw(scope, uploads);
	}
	await fileOriginIsNow(scope, change.fileId, change.remote.path);
};

const applyFileChange = async (
	scope: Scope,
	change: Extract<PullChange, { kind: 'displace-file' | 'delete-file' | 'reupload-file' }>,
	now: () => number
): Promise<void> => {
	const file = await ownFile(scope, change.fileId);
	// An id that is not here is a no-op, as for a passage.
	if (file === undefined) return;
	if (change.kind === 'displace-file') {
		await ensureFolderChain(scope, parentPath(change.path), now);
		await scope.files.put({ ...file, path: change.path });
		await rebaseFileOps(scope, file.id, file.path, change.path);
		return;
	}
	if (file.remoteId === undefined) {
		// Never the remote's to take: a pending file exists nowhere else.
		if (change.kind === 'delete-file') {
			throw new Error(`File ${file.id} is pending, and not the remote's to delete`);
		}
		return;
	}
	await handOver(scope, file);
	if (change.kind === 'delete-file') {
		await forgetFile(scope, file.id);
		return;
	}
	// Gone from the remote, and wanted there: sent again from here.
	const held = await scope.fileBytes.get(fileKey(file.id));
	await forgetFile(scope, file.id);
	await scope.files.put({
		connectionId: LIBRARY,
		id: file.id,
		path: file.path,
		size: file.size,
	});
	if (held !== undefined && heldBytesAreCurrent(file, held)) {
		const { version: _version, ...bytes } = held;
		await scope.fileBytes.put({ ...bytes, pinned: 1 });
	}
	await queue(scope, { op: 'upload', fileId: file.id, path: file.path }, now);
};

const upsertNote = async (
	scope: Scope,
	change: Extract<PullChange, { kind: 'upsert-note' }>,
	read: Read,
	now: () => number
): Promise<void> => {
	// The engine names the passage; the store never guesses by path.
	const existing = await ownNote(scope, change.id);
	// Decided against a clean passage that has been written since.
	if (existing !== undefined && isDirty(existing)) {
		throw new Error(`Note ${change.id} changed after its upsert was decided`);
	}
	await ensureFolderChain(scope, parentPath(change.path), now);
	await scope.notes.put({
		...pulledRow({
			id: change.id,
			connectionId: LIBRARY,
			path: change.path,
			source: change.content,
			existing,
			now: now(),
			parsed: readFor(read, change),
		}),
		remoteId: change.remote.remoteId,
		remoteVersion: change.remote.version,
		syncedHash: change.syncedHash,
	});
	// The remote has just said where this passage's file is.
	await originIsNow(scope, change.id, change.path);
};

const deleteNote = async (scope: Scope, id: string): Promise<void> => {
	const note = await ownNote(scope, id);
	// An id that is not here is a no-op: a rejected batch is retried for
	// ever, because the cursor moves only with it.
	if (note === undefined) return;
	if (isDirty(note)) throw new Error(`Note ${id} changed after its delete was decided`);
	await scope.notes.delete(noteKey(note));
};

/**
 * A passage the rescan did not return, where the provider said its own copy
 * may be what lost it. Everything the remote gave the row goes, and the
 * write that puts it back is queued here, since a clean passage is owed no
 * op. A tombstone owes its delete and nothing else, and keeps the
 * `remoteId` that delete is addressed by.
 */
const reuploadNote = async (scope: Scope, id: string, now: () => number): Promise<void> => {
	const note = await ownNote(scope, id);
	if (note === undefined || isTombstone(note)) return;
	await scope.notes.put({ ...withoutRemote(note), dirty: 1 });
	await queue(scope, { op: 'write', noteId: note.id, path: note.path }, now);
};

/** The same for a collection, which never cascades: its passages are named too. */
const reuploadFolder = async (scope: Scope, path: string, now: () => number): Promise<void> => {
	const folder = await scope.folders.get([LIBRARY, path]);
	if (folder === undefined) return;
	const { remoteId: _remoteId, ...rest } = folder;
	await scope.folders.put(rest);
	await queue(scope, { op: 'mkdir', path }, now);
};

/** The collection a pulled file needs, made if the library has not got it. */
const ensureFolder = async (
	scope: Scope,
	path: string,
	remoteId: string | undefined,
	now: () => number
): Promise<void> => {
	if (path === ROOT) return;
	await ensureFolderChain(scope, parentPath(path), now);
	const existing = await scope.folders.get([LIBRARY, path]);
	await scope.folders.put({
		connectionId: LIBRARY,
		path,
		createdAt: existing?.createdAt ?? now(),
		// An `ensure-folder` without an id says nothing about the one the row
		// already has, so it is kept rather than forgotten.
		...(remoteId === undefined
			? existing?.remoteId === undefined
				? {}
				: { remoteId: existing.remoteId }
			: { remoteId }),
	});
};

export const applyChange = async (
	scope: Scope,
	change: PullChange,
	read: Read,
	connectionId: string,
	now: () => number
): Promise<void> => {
	if (isFileChange(change)) {
		await (change.kind === 'upsert-file'
			? upsertFile(scope, change, now)
			: applyFileChange(scope, change, now));
		return;
	}
	switch (change.kind) {
		case 'upsert-note':
			await upsertNote(scope, change, read, now);
			return;
		case 'merge-note':
			await applyMerge(scope, change, read, now);
			return;
		case 'adopt-version': {
			const note = await requireNote(scope, change.id);
			await scope.notes.put({
				...note,
				remoteId: change.remote.remoteId,
				remoteVersion: change.remote.version,
				...syncedHashOf(change.syncedHash),
			});
			await originIsNow(scope, change.id, change.remote.path);
			return;
		}
		case 'move-note': {
			const note = await requireNote(scope, change.id);
			await ensureFolderChain(scope, parentPath(change.path), now);
			await scope.notes.put({
				...note,
				path: change.path,
				remoteId: change.remote.remoteId,
				remoteVersion: change.remote.version,
				...syncedHashOf(change.syncedHash),
			});
			await rebaseOwnOps(scope, note.id, note.path, change.path);
			return;
		}
		case 'delete-note':
			await deleteNote(scope, change.id);
			return;
		case 'detach-note': {
			const note = await ownNote(scope, change.id);
			if (note !== undefined) await scope.notes.put(withoutRemote(note));
			return;
		}
		case 'displace-note': {
			const note = await ownNote(scope, change.id);
			if (note === undefined) return;
			// Words and dirty flag untouched: it is only moving out of the way.
			await ensureFolderChain(scope, parentPath(change.path), now);
			await scope.notes.put({ ...note, path: change.path });
			await rebaseOwnOps(scope, note.id, note.path, change.path);
			return;
		}
		case 'ensure-folder':
			await ensureFolder(scope, change.path, change.remoteId, now);
			return;
		case 'reupload-note':
			await reuploadNote(scope, change.id, now);
			return;
		case 'reupload-folder':
			await reuploadFolder(scope, change.path, now);
			return;
		case 'move-folder':
			await moveFolder(scope, connectionId, change.from, change.to, change.remoteId);
			return;
		case 'delete-folder':
			await deleteFolder(
				scope,
				connectionId,
				change.path,
				change.keep,
				change.was,
				change.keepFiles
			);
			return;
		// One record per file: a second for the same id is the file renamed.
		case 'unreadable':
			await relist(scope, connectionId, (files) => {
				const { remoteId } = change.file;
				const record = listed(change.file);
				return files.some((file) => file.remoteId === remoteId)
					? files.map((file) => (file.remoteId === remoteId ? record : file))
					: [...files, record];
			});
			return;
		case 'forget-unreadable':
			await relist(scope, connectionId, (files) =>
				files.filter((file) => file.remoteId !== change.remoteId)
			);
			return;
		case 'conflict':
			await applyConflict(scope, change.resolution, now);
			return;
	}
};
