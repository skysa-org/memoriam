import type { ProviderKind } from '@skysa/protocol';
import type { PromiseExtended } from 'dexie';

import {
	LOCAL_CONNECTION_ID,
	type MemoriamDatabase,
	type NoteRecord,
	type SyncStateRecord,
} from './db.js';
import { deviceId } from './device.js';
import { queueByNotebook } from './queue.js';
import { rowsOf } from './rows.js';
import { isLive } from './rowStates.js';
import { connectionTables, writerTables } from './scopes.js';

/**
 * The library is bound to a connection already: let that one go first
 * (docs/ARCHITECTURE.md#sync).
 */
export class AlreadyBoundError extends Error {
	override readonly name = 'AlreadyBoundError';

	constructor(readonly connectionId: string) {
		super(`The library already syncs with connection ${connectionId}`);
	}
}

export interface Binding {
	/** The id `apps/api` gave the connection. */
	readonly connectionId: string;
	readonly provider: ProviderKind;
	readonly accountId?: string;
	readonly displayName?: string;
}

/** The connection the library is bound to, if any. */
export const boundConnection = async (
	db: Pick<MemoriamDatabase, 'syncState'>
): Promise<SyncStateRecord | undefined> => (await db.syncState.toArray())[0];

const BINDINGS_KEY = 'sync.bindings';

export const bindingCount = (db: Pick<MemoriamDatabase, 'prefs'>): PromiseExtended<number> =>
	db.prefs.get(BINDINGS_KEY).then((record) => Number(record?.value ?? 0));

const countBinding = (db: Pick<MemoriamDatabase, 'prefs'>): PromiseExtended<string> =>
	bindingCount(db).then((count) => db.prefs.put({ key: BINDINGS_KEY, value: String(count + 1) }));

/**
 * Change the binding's row, if the library is still bound to `connectionId`:
 * what a sync learns on its way — a root, when it last pulled, a token — is
 * about that connection, and a row let go of meanwhile must not come back.
 */
export const updateBinding = (
	db: Pick<MemoriamDatabase, 'syncState' | 'transaction'>,
	connectionId: string,
	change: (state: SyncStateRecord) => SyncStateRecord
): Promise<void> =>
	db.transaction('rw', db.syncState, async () => {
		const state = await db.syncState.get(connectionId);
		if (state !== undefined) await db.syncState.put(change(state));
	});

/**
 * What the server says of the account the library is bound to: its id at the
 * provider, and what it is called, each only where it was said. Only if the
 * library is still bound as it was when the server was asked (`since`, from
 * `bindingCount`); answers whether it was.
 */
export const rememberAccount = (
	db: MemoriamDatabase,
	account: {
		connectionId: string;
		accountId?: string | null;
		displayName?: string | null;
		since: number;
	}
): Promise<boolean> =>
	db.transaction('rw', [db.syncState, db.prefs], async () => {
		if ((await bindingCount(db)) !== account.since) return false;
		const state = await db.syncState.get(account.connectionId);
		if (state === undefined) return false;
		const said = <T>(value: T | null | undefined): value is T =>
			value !== null && value !== undefined && value !== '';
		await db.syncState.put({
			...state,
			...(said(account.accountId) ? { accountId: account.accountId } : {}),
			...(said(account.displayName) ? { displayName: account.displayName } : {}),
		});
		return true;
	});

const loose = ({
	remoteId: _remoteId,
	remoteVersion: _remoteVersion,
	syncedHash: _syncedHash,
	...row
}: NoteRecord): NoteRecord => row;

/**
 * Bind the library to a connection, and queue everything it has for it,
 * collection by collection: the first sync then pulls what the remote has and
 * sends the rest. A passage the remote has too is merged on that pull (§10,
 * "Merge before a conflict copy"), or kept twice where the two differ in their
 * words. Binding again to the connection it is bound to does nothing.
 */
export const bindLibrary = (
	db: MemoriamDatabase,
	binding: Binding,
	now: number = Date.now()
): Promise<SyncStateRecord> =>
	db.transaction('rw', [...writerTables(db), db.prefs], async () => {
		const bound = await boundConnection(db);
		if (bound?.connectionId === binding.connectionId) return bound;
		if (bound !== undefined) throw new AlreadyBoundError(bound.connectionId);

		const state: SyncStateRecord = {
			connectionId: binding.connectionId,
			provider: binding.provider,
			...(binding.accountId === undefined ? {} : { accountId: binding.accountId }),
			...(binding.displayName === undefined ? {} : { displayName: binding.displayName }),
			clientId: await deviceId(db),
			boundAt: now,
		};
		await db.syncState.add(state);
		await countBinding(db);

		const notes = (await rowsOf(db.notes, LOCAL_CONNECTION_ID).toArray()).filter(isLive);
		const owed = notes.map((note) => ({ ...loose(note), dirty: 1 as const }));
		await db.notes.bulkPut(owed);
		const folders = await rowsOf(db.folders, LOCAL_CONNECTION_ID).toArray();
		await queueByNotebook(db, LOCAL_CONNECTION_ID, {
			folders: folders.map((folder) => folder.path),
			notes: owed,
		});
		return state;
	});

/**
 * Let the connection go, and keep the library as it is here. Everything the
 * remote was owed is forgotten: there is nowhere to send it, and binding again
 * queues the whole library afresh. A passage deleted here and not yet deleted
 * there goes for good, here; the remote keeps its file, which a later binding
 * to the same account brings back.
 *
 * The files sync kept beside the passages go with the binding: they were the
 * remote's, and nothing here ever held their bytes.
 *
 * `only` is for a decision made from a server's answer, about one connection:
 * nothing is let go unless the library is still bound to it, and, given
 * `since`, has not been bound or let go meanwhile. Answers whether the library
 * was let go of.
 */
export const unbindLibrary = (
	db: MemoriamDatabase,
	only?: { connectionId: string; since?: number }
): Promise<boolean> =>
	db.transaction('rw', connectionTables(db), async () => {
		const bound = await boundConnection(db);
		if (only !== undefined) {
			const moved = only.since !== undefined && (await bindingCount(db)) !== only.since;
			if (moved || bound?.connectionId !== only.connectionId) return false;
		}
		if (bound !== undefined) await countBinding(db);
		await db.syncState.clear();
		await rowsOf(db.opQueue, LOCAL_CONNECTION_ID).delete();

		const notes = await rowsOf(db.notes, LOCAL_CONNECTION_ID).toArray();
		await db.notes.bulkDelete(
			notes.filter((note) => !isLive(note)).map((note) => [note.connectionId, note.id])
		);
		await db.notes.bulkPut(notes.filter(isLive).map(loose));

		const folders = await rowsOf(db.folders, LOCAL_CONNECTION_ID).toArray();
		await db.folders.bulkPut(folders.map(({ remoteId: _remoteId, ...folder }) => folder));

		await rowsOf(db.files, LOCAL_CONNECTION_ID).delete();
		await rowsOf(db.fileBytes, LOCAL_CONNECTION_ID).delete();
		return true;
	});
