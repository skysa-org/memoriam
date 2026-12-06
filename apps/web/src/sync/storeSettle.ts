import { foldName, isWithin, normalizePath } from '@skysa/storage';
import type { OpOutcome } from '@skysa/sync';

import { type FileRecord, noteKey, type NoteRecord, type OpQueueRecord } from '../store/db.js';
import { queueMove, queueWrite } from '../store/queue.js';
import { rowsOf } from '../store/rows.js';
import { isTombstone } from '../store/rowStates.js';
import {
	fileKey,
	fileOpsOf,
	fileOriginIsNow,
	forgetFile,
	ownFile,
	ownNote,
	queue,
	refuseTwin,
	releaseBytes,
	requireNote,
} from './storeLibrary.js';
import {
	cachedAs,
	type FileOutcome,
	heldBytesAreCurrent,
	isFileOutcome,
	LIBRARY,
	type Scope,
	withoutRemote,
} from './storeRecords.js';

/**
 * What a pushed op achieved, recorded against the row as it stands now
 * (docs/ARCHITECTURE.md#sync). The engine held the op at the network, and
 * a later change of the user's may already have withdrawn it.
 */

/**
 * Every `rmdir` over `path`, sent to the back of the queue, behind the op
 * just queued to take the file out of it.
 */
const rmdirsBehind = async (scope: Scope, path: string): Promise<void> => {
	const ops = await rowsOf(scope.opQueue, LIBRARY).sortBy('seq');
	const fold = (each: string) => foldName(normalizePath(each));
	const over = ops.filter((op) => op.op === 'rmdir' && isWithin(fold(path), fold(op.path)));
	await scope.opQueue.bulkDelete(over.flatMap((op) => (op.seq === undefined ? [] : [op.seq])));
	await scope.opQueue.bulkAdd(over.map(({ seq: _seq, ...op }) => op));
};

const settleUpload = async (
	scope: Scope,
	outcome: Extract<OpOutcome, { kind: 'uploaded' }>,
	now: () => number
): Promise<void> => {
	const file = await ownFile(scope, outcome.fileId);
	// Deleted while its bytes were on the way: what they made goes too.
	if (file === undefined) {
		await queue(
			scope,
			{
				op: 'delete-file',
				path: outcome.remote.path,
				remoteId: outcome.remote.remoteId,
			},
			now
		);
		await rmdirsBehind(scope, outcome.remote.path);
		return;
	}
	await refuseTwin(scope, file.id, outcome.remote.remoteId);
	const moved = file.path !== outcome.sentAs;
	await scope.files.put({
		...file,
		path: moved ? file.path : outcome.remote.path,
		remoteId: outcome.remote.remoteId,
		remoteVersion: outcome.remote.version,
		size: outcome.remote.size ?? file.size,
	});
	await releaseBytes(scope, file.id, outcome.remote.version);
	if (moved) {
		await queue(
			scope,
			{
				op: 'move-file',
				fileId: file.id,
				path: outcome.remote.path,
				targetPath: file.path,
			},
			now
		);
		await rmdirsBehind(scope, outcome.remote.path);
	}
};

const settleFileMove = async (
	scope: Scope,
	outcome: Extract<OpOutcome, { kind: 'moved-file' }>,
	withdrawn: boolean,
	now: () => number
): Promise<void> => {
	const file = await ownFile(scope, outcome.fileId);
	if (file === undefined) return;
	await refuseTwin(scope, file.id, outcome.remote.remoteId);
	// A move leaves the bytes as they were — unless it landed on another file
	// and took that one for its own, whose bytes nobody here has read.
	const held = await scope.fileBytes.get(fileKey(file.id));
	const same = outcome.remote.remoteId === file.remoteId;
	if (held !== undefined && held.pinned === 0 && !same) {
		await scope.fileBytes.delete(fileKey(file.id));
	}
	if (held !== undefined && held.pinned === 0 && same && heldBytesAreCurrent(file, held)) {
		await scope.fileBytes.put(cachedAs(held, outcome.remote.version));
	}
	const landed: FileRecord = {
		...file,
		remoteId: outcome.remote.remoteId,
		remoteVersion: outcome.remote.version,
	};
	const queued = (await fileOpsOf(scope, file.id)).some(
		(op) => op.op === 'move-file' && op.seq !== undefined
	);
	await scope.files.put(withdrawn ? landed : { ...landed, path: outcome.remote.path });
	await fileOriginIsNow(scope, file.id, outcome.remote.path);
	if (withdrawn && !queued && file.path !== outcome.remote.path) {
		await queue(
			scope,
			{
				op: 'move-file',
				fileId: file.id,
				path: outcome.remote.path,
				targetPath: file.path,
			},
			now
		);
	}
};

const settleFile = async (
	scope: Scope,
	outcome: FileOutcome,
	withdrawn: boolean,
	now: () => number
): Promise<void> => {
	if (outcome.kind === 'uploaded') {
		await settleUpload(scope, outcome, now);
		return;
	}
	if (outcome.kind === 'moved-file') {
		await settleFileMove(scope, outcome, withdrawn, now);
		return;
	}
	await forgetFile(scope, outcome.fileId);
};

/**
 * Record what an op achieved, against the passage as it now stands. The
 * engine held the op while it was at the network, and the user may have
 * gone on meanwhile; `withdrawn` says the op itself is gone from the queue,
 * which only a later change of the user's does (`store/queue.ts`).
 */
export const settle = async (
	scope: Scope,
	seq: number,
	outcome: OpOutcome,
	op: OpQueueRecord | undefined,
	now: () => number
): Promise<void> => {
	const withdrawn = op === undefined;
	if (outcome.kind === 'done') return;
	if (outcome.kind === 'made-folder') {
		const folder = await scope.folders.get([LIBRARY, outcome.path]);
		if (folder !== undefined) {
			await scope.folders.put({ ...folder, remoteId: outcome.remote.remoteId });
		}
		return;
	}
	if (outcome.kind === 'purged') {
		const note = await ownNote(scope, outcome.noteId);
		if (note === undefined) return;
		if (isTombstone(note)) {
			await scope.notes.delete(noteKey(note));
			return;
		}
		// Restored while its delete was on the way. The remote copy is gone,
		// but the passage is the user's again: kept, cut loose from the file,
		// and owed a write that makes the file again.
		const restored: NoteRecord = { ...withoutRemote(note), dirty: 1 };
		await scope.notes.put(restored);
		await queueWrite(scope, restored);
		return;
	}
	if (isFileOutcome(outcome)) {
		await settleFile(scope, outcome, withdrawn, now);
		return;
	}
	const note = await requireNote(scope, outcome.noteId);
	const remote = {
		remoteId: outcome.remote.remoteId,
		remoteVersion: outcome.remote.version,
	};
	if (outcome.kind === 'moved' && !withdrawn) {
		// Where it landed, which is not always where it was sent: a name the
		// remote would not give up puts the rename beside it.
		await scope.notes.put({ ...note, ...remote, path: outcome.remote.path });
		return;
	}
	if (outcome.kind === 'moved') {
		// Renamed again while this move was on its way.
		const moved: NoteRecord = { ...note, ...remote };
		await scope.notes.put(moved);
		await queueMove(scope, moved, outcome.remote.path);
		return;
	}
	// Written again while the request was in flight — practised, most
	// likely: the remote's bytes are not these, so the passage stays dirty
	// and is owed another write.
	const same = note.source === outcome.content;
	const pushed: NoteRecord = {
		...note,
		...remote,
		// The remote holds these bytes whether or not the passage still does.
		syncedHash: outcome.syncedHash,
		...(same ? { dirty: 0 as const } : {}),
	};
	await scope.notes.put(pushed);
	// As lazy as the write that is landing: a pass made while it was on its
	// way waits for the next sync as the pass before it did. An edit has
	// queued a write that is not lazy already.
	if (!same) await queueWrite(scope, pushed, seq, op?.lazy === true ? 'lazy' : 'soon');
	// Renamed while its write was in flight: the file is where the write put
	// it; the passage stays where the user put it, and moves there.
	if (note.path !== outcome.remote.path) {
		await queueMove(scope, pushed, outcome.remote.path);
	}
};
