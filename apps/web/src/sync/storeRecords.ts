import type { OpOutcome, SyncFile, SyncFolder, SyncNote, SyncOp } from '@skysa/sync';
import { z } from 'zod';

import {
	type FileBytesRecord,
	type FileRecord,
	type FolderRecord,
	LOCAL_CONNECTION_ID,
	type MemoriamDatabase,
	type NoteRecord,
	type OpQueueRecord,
} from '../store/db.js';
import { isLive } from '../store/rowStates.js';

/**
 * Dexie rows as the sync engine's notes, folders, files and ops
 * (docs/ARCHITECTURE.md#sync). A row the schema cannot read is a `malformed`
 * op: kept, so the rest of the queue still reads and the push stops on it.
 */

export type Scope = Pick<
	MemoriamDatabase,
	'notes' | 'folders' | 'opQueue' | 'syncState' | 'files' | 'fileBytes'
>;

/** Every row the library has, whichever connection it is bound to. */
export const LIBRARY = LOCAL_CONNECTION_ID;

/**
 * Dirty as the engine means it: writing here that has not reached the remote.
 * A tombstone is never that, whatever its flag says: it has nothing left to
 * send but its delete, which is the queued op. Reported dirty, a tombstone
 * meeting a remote change would be a conflict, whose copy is a new passage
 * holding the text the user deleted. Reported clean, the pull writes the row
 * back and the delete behind it purges it: skysa-notes' "the delete wins".
 */
export const isDirty = (note: NoteRecord): boolean => note.dirty === 1 && isLive(note);

export const toSyncNote = (note: NoteRecord): SyncNote => ({
	id: note.id,
	path: note.path,
	content: note.source,
	...(note.remoteId === undefined ? {} : { remoteId: note.remoteId }),
	...(note.remoteVersion === undefined ? {} : { remoteVersion: note.remoteVersion }),
	...(note.syncedHash === undefined ? {} : { syncedHash: note.syncedHash }),
	dirty: isDirty(note),
});

export const toSyncFolder = (folder: FolderRecord): SyncFolder => ({
	path: folder.path,
	...(folder.remoteId === undefined ? {} : { remoteId: folder.remoteId }),
});

/**
 * A queued row as the op it is, by its kind (#447): each kind with what it
 * cannot be sent without. Every version of the app has queued each kind
 * with these, so a row that fits none is one a store lost a column of, or one of a
 * kind a later version queued — read as `malformed` rather than thrown on,
 * so the rest of the queue still reads, and kept: the engine fails it until
 * the push stops on it and says why.
 */
const queued = { seq: z.number(), path: z.string(), attempts: z.number() };
const opSchema = z.discriminatedUnion('op', [
	z.object({ ...queued, op: z.literal('write'), noteId: z.string() }),
	z.object({ ...queued, op: z.literal('move'), noteId: z.string(), targetPath: z.string() }),
	z.object({ ...queued, op: z.literal('delete'), noteId: z.string() }),
	z.object({ ...queued, op: z.literal('mkdir') }),
	z.object({ ...queued, op: z.literal('rmdir'), remoteId: z.string().optional() }),
	z.object({
		...queued,
		op: z.literal('upload'),
		fileId: z.string(),
		copyOf: z.string().optional(),
	}),
	z.object({
		...queued,
		op: z.literal('move-file'),
		fileId: z.string(),
		targetPath: z.string(),
	}),
	z.object({ ...queued, op: z.literal('delete-file'), remoteId: z.string() }),
]) satisfies z.ZodType<Exclude<SyncOp, { op: 'malformed' }>>;

export const toSyncOp = (record: OpQueueRecord): SyncOp => {
	if (record.seq === undefined) throw new Error('A queued op was read back without its seq');
	const read = opSchema.safeParse(record);
	return read.success
		? read.data
		: {
				op: 'malformed',
				seq: record.seq,
				path: String(record.path),
				// A row that lost its count too starts again from none, so
				// that failing it counts up to the limit rather than to NaN.
				attempts: Number.isFinite(record.attempts) ? record.attempts : 0,
				problem: `${String(record.op)} ${z.prettifyError(read.error)}`,
			};
};

export const toSyncFile = (file: FileRecord): SyncFile => ({
	id: file.id,
	path: file.path,
	...(file.remoteId === undefined ? {} : { remoteId: file.remoteId }),
	...(file.remoteVersion === undefined ? {} : { remoteVersion: file.remoteVersion }),
	size: file.size,
});

export type FileOutcome = Extract<OpOutcome, { kind: 'uploaded' | 'moved-file' | 'lost-file' }>;

const FILE_OUTCOMES: ReadonlySet<OpOutcome['kind']> = new Set([
	'uploaded',
	'moved-file',
	'lost-file',
]);

export const isFileOutcome = (outcome: OpOutcome): outcome is FileOutcome =>
	FILE_OUTCOMES.has(outcome.kind);

/**
 * Whether held bytes are the file's: held because they are not up yet, or
 * cached under the version the row is bound to.
 */
export const heldBytesAreCurrent = (file: FileRecord, held: FileBytesRecord): boolean =>
	held.pinned === 1 || (held.version !== undefined && held.version === file.remoteVersion);

/** Cached rather than held: the version they are, and nothing pinning them. */
export const cachedAs = (
	{ version: _version, ...held }: FileBytesRecord,
	version: string
): FileBytesRecord => ({ ...held, version, pinned: 0 });

/** Cut loose from its file, and so from the bytes it last agreed with it on. */
export const withoutRemote = ({
	remoteId: _remoteId,
	remoteVersion: _remoteVersion,
	syncedHash: _syncedHash,
	...note
}: NoteRecord): NoteRecord => note;

/** Absent says the hash already stored still holds (`PullChange`). */
export const syncedHashOf = (syncedHash: string | undefined) =>
	syncedHash === undefined ? {} : { syncedHash };
