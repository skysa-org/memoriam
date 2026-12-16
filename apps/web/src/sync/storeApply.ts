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

// docs/ARCHITECTURE.md#pull-apply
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

type Read = ReadonlyMap<PullChange, ParsedPassageFile>;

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
	await scope.syncState.put(after.length === 0 ? rest : { ...rest, unreadable: after });
};

export const applyConflict = async (
	scope: Scope,
	resolution: ConflictResolution,
	now: () => number
): Promise<void> => {
	const note = await requireNote(scope, resolution.noteId);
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

	const ops = await noteOpsOf(scope, resolution.noteId);
	await withdraw(
		scope,
		ops.filter((op) => op.op === 'write')
	);
	await originIsNow(scope, resolution.noteId, resolution.remote.path);

	if (isTombstone(note)) return;

	const copyContent = conflictContent(note.source, resolution.copyId);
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
		dirty: 1,
	});
	await queue(scope, { op: 'write', noteId: resolution.copyId, path: resolution.copyPath }, now);
};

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

	const notes = await notesWithin(scope, from);
	await scope.notes.bulkPut(
		notes.map((note) => ({ ...note, path: rebasePath(note.path, from, to) }))
	);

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
	if (normalizePath(path) === ROOT) return;
	await relist(scope, connectionId, (files) =>
		files.filter((file) => !isWithin(file.path, path))
	);
	if ((await scope.folders.get([LIBRARY, path])) === undefined) return;

	const folders = (await foldersOf(scope)).filter((folder) => isWithin(folder.path, path));
	await scope.folders.bulkDelete(folders.map((folder) => [LIBRARY, folder.path]));

	const spared = new Set([
		...keep,
		...(await movedOut(scope, 'move', (op) => op.noteId, path, was)),
	]);
	const inside = (await notesOf(scope)).filter(
		(note) => isWithin(note.path, path) && !spared.has(note.id)
	);
	await scope.notes.bulkDelete(inside.filter((note) => !isDirty(note)).map(noteKey));
	await scope.notes.bulkPut(inside.filter(isDirty).map(withoutRemote));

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
	if (file === undefined) return;
	if (change.kind === 'displace-file') {
		await ensureFolderChain(scope, parentPath(change.path), now);
		await scope.files.put({ ...file, path: change.path });
		await rebaseFileOps(scope, file.id, file.path, change.path);
		return;
	}
	if (file.remoteId === undefined) {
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
	const existing = await ownNote(scope, change.id);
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
	await originIsNow(scope, change.id, change.path);
};

const deleteNote = async (scope: Scope, id: string): Promise<void> => {
	const note = await ownNote(scope, id);
	if (note === undefined) return;
	if (isDirty(note)) throw new Error(`Note ${id} changed after its delete was decided`);
	await scope.notes.delete(noteKey(note));
};

const reuploadNote = async (scope: Scope, id: string, now: () => number): Promise<void> => {
	const note = await ownNote(scope, id);
	if (note === undefined || isTombstone(note)) return;
	await scope.notes.put({ ...withoutRemote(note), dirty: 1 });
	await queue(scope, { op: 'write', noteId: note.id, path: note.path }, now);
};

const reuploadFolder = async (scope: Scope, path: string, now: () => number): Promise<void> => {
	const folder = await scope.folders.get([LIBRARY, path]);
	if (folder === undefined) return;
	const { remoteId: _remoteId, ...rest } = folder;
	await scope.folders.put(rest);
	await queue(scope, { op: 'mkdir', path }, now);
};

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
