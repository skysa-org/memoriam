import type { ClientStore, TokenStates } from '@skysa/client';
import { outOfAttempts } from '@skysa/sync';
import { liveQuery } from 'dexie';

import { bindingCount, boundConnection, updateBinding } from '../store/connection.js';
import { LOCAL_CONNECTION_ID, type MemoriamDatabase } from '../store/db.js';
import { MAX_OP_ATTEMPTS } from '../store/queue.js';
import { rowsOf } from '../store/rows.js';
import { createDexieSyncStore, toSyncOp } from './store.js';

// docs/ARCHITECTURE.md#sync-ports
const LIBRARY = LOCAL_CONNECTION_ID;

const tokenStatesOf = (db: MemoriamDatabase): TokenStates => ({
	read: async (connectionId) => {
		const state = await db.syncState.get(connectionId);
		const token =
			state?.accessToken === undefined || state.accessTokenExpiresAt === undefined
				? undefined
				: { accessToken: state.accessToken, expiresAt: state.accessTokenExpiresAt };
		return { detached: false, token };
	},
	keep: (connectionId, token) =>
		updateBinding(
			db,
			connectionId,
			({ accessToken: _token, accessTokenExpiresAt: _expiry, ...rest }) =>
				token === undefined
					? rest
					: {
							...rest,
							accessToken: token.accessToken,
							accessTokenExpiresAt: token.expiresAt,
						}
		),
});

const resetAttempts = async (db: MemoriamDatabase): Promise<void> => {
	const tried = await rowsOf(db.opQueue, LIBRARY)
		.filter((op) => op.attempts > 0)
		.toArray();
	await db.opQueue.bulkPut(tried.map((op) => ({ ...op, attempts: 0 })));
};

const watching = <T>(query: () => Promise<T>, next: (value: T) => void): (() => void) => {
	const subscription = liveQuery(query).subscribe({ next });
	return () => {
		subscription.unsubscribe();
	};
};

/**
 * The scheduler's side of the device (`ClientStore`), over the tables the app
 * owns: the binding's `syncState` row, its queue and its store.
 */
export const clientStoreOf = (db: MemoriamDatabase): ClientStore => ({
	watchShown: (next) =>
		watching(
			() => boundConnection(db),
			(state) => {
				next(
					state === undefined
						? undefined
						: {
								connectionId: state.connectionId,
								provider: state.provider,
								clientId: state.clientId,
								lastSyncAt: state.lastSyncAt,
								detached: false,
							}
				);
			}
		),
	bindings: () => bindingCount(db),
	verifyResume: () => Promise.resolve({ superseded: false }),
	needsRoot: async (connectionId) => {
		const state = await db.syncState.get(connectionId);
		return state !== undefined && state.rootId === undefined;
	},
	keepRoot: (connectionId, rootId) =>
		updateBinding(db, connectionId, (bound) => ({ ...bound, rootId })),
	pulled: (connectionId, at) =>
		updateBinding(db, connectionId, (bound) => ({ ...bound, lastSyncAt: at })),
	finishImport: () => Promise.resolve(),
	rescan: (connectionId) =>
		db.transaction('rw', db.syncState, db.opQueue, async () => {
			const state = await db.syncState.get(connectionId);
			if (state === undefined) return;
			const { cursor: _cursor, ...kept } = state;
			await db.syncState.put(kept);
			await resetAttempts(db);
		}),
	releaseOps: () => db.transaction('rw', db.opQueue, () => resetAttempts(db)),
	failingOps: async (_connectionId, maxAttempts) => {
		const failing = await rowsOf(db.opQueue, LIBRARY)
			.filter((op) => outOfAttempts(op, maxAttempts))
			.toArray();
		return failing.map((row) => ({ op: toSyncOp(row), lastError: row.lastError }));
	},
	watchQueue: (_connectionId, next) =>
		watching(() => rowsOf(db.opQueue, LIBRARY).primaryKeys(), next),
	queuedAfter: (_connectionId, seq) =>
		db.opQueue
			.where('seq')
			.above(seq)
			.filter((op) => op.connectionId === LIBRARY)
			.toArray(),
	syncStore: (connectionId) => createDexieSyncStore(db, { connectionId }),
	credentials: db,
	tokens: tokenStatesOf(db),
	heldUp: () => undefined,
	maxAttempts: MAX_OP_ATTEMPTS,
});
