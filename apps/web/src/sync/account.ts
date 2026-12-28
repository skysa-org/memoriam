import {
	type ApiClient,
	beginConnect,
	type Connection,
	credentialFor,
	forgetCredential,
	heldConnectCode,
	keepCredential,
	pendingCredential,
	type Refusal,
	type Result,
} from '@skysa/client';
import type { ProviderKind } from '@skysa/protocol';

import {
	bindingCount,
	bindLibrary,
	boundConnection,
	rememberAccount,
	unbindLibrary,
} from '../store/connection.js';
import type { CredentialRecord, MemoriamDatabase } from '../store/db.js';

/** Providers the app can sync with (docs/ARCHITECTURE.md#account-rules). */
export const CONNECTABLE: readonly ProviderKind[] = ['dropbox', 'onedrive', 'gdrive'];

/** Each provider's own name, which is the same in every language. */
export const PROVIDER_LABELS: Readonly<Record<ProviderKind, string>> = {
	dropbox: 'Dropbox',
	onedrive: 'OneDrive',
	gdrive: 'Google Drive',
	webdav: 'WebDAV',
};

export type AccountState = { kind: 'connected'; connection: Connection } | { kind: 'none' };

type Client = Pick<ApiClient, 'withCredential'>;

/**
 * Start connecting `provider`: a credential written down, and the address of
 * the provider's consent screen to send the browser to. The credential **must**
 * be written before the browser leaves (`beginConnect`), which is why this is
 * the one way to ask. The code an operator's gate took, while this device holds
 * it, goes too: the policy decides with it at the callback (`connectCode.ts`).
 */
export const startConnecting = async (
	db: MemoriamDatabase,
	client: Pick<ApiClient, 'startConnect'>,
	provider: ProviderKind,
	returnTo: string
): Promise<Result<string>> => {
	const { credentialHash } = await beginConnect(db, provider);
	return client.startConnect(provider, credentialHash, returnTo, heldConnectCode());
};

/**
 * Confirm the connection the library is bound to, with the credential this
 * device holds for it. The only outcomes are "still there", "gone for good",
 * and "could not ask" — which throws: offline is not an answer.
 */
export const reconcileAccount = (db: MemoriamDatabase, client: Client): Promise<AccountState> =>
	reconcileOnce(db, client, true);

const reconcileOnce = async (
	db: MemoriamDatabase,
	client: Client,
	again: boolean
): Promise<AccountState> => {
	const since = await bindingCount(db);
	const bound = await boundConnection(db);
	if (bound === undefined) return { kind: 'none' };
	const { connectionId } = bound;

	const held = await credentialFor(db, connectionId);
	if (held === undefined) return letGo(db, client, connectionId, since, again);

	const result = await client.withCredential(held.credential).connection();
	if (!result.ok) {
		if (result.refusal !== 'credential_revoked' && result.refusal !== 'not_found') {
			throw new Error(`the server refused to answer for this connection: ${result.refusal}`);
		}
		await forgetCredential(db, connectionId);
		return letGo(db, client, connectionId, since, again);
	}

	const connection = result.value;
	if (!CONNECTABLE.includes(connection.provider)) return { kind: 'none' };

	const applied = await rememberAccount(db, {
		connectionId,
		accountId: connection.accountId,
		displayName: connection.displayName,
		since,
	});
	if (!applied) return retry(db, client, again);
	return { kind: 'connected', connection };
};

const letGo = async (
	db: MemoriamDatabase,
	client: Client,
	connectionId: string,
	since: number,
	again: boolean
): Promise<AccountState> =>
	(await unbindLibrary(db, { connectionId, since }))
		? { kind: 'none' }
		: retry(db, client, again);

const retry = (db: MemoriamDatabase, client: Client, again: boolean): Promise<AccountState> => {
	if (!again) throw new Error('The library changed connection while the server was being asked');
	return reconcileOnce(db, client, false);
};

/**
 * Take up the connection a flow just consented to, and bind the library to it.
 *
 * The credential was written down before the browser left for the provider
 * (`beginConnect`), so this is where it finds out what it reaches. Until the
 * server answers there is no id to file it under, which is why it is not
 * promoted in place.
 *
 * A library bound to another connection is let go of first: there is one
 * library, and connecting is choosing where it syncs. Every passage stays
 * (`unbindLibrary`), and the binding queues them all for the new remote. The
 * credential that reached the old one is retired, as is one this device held
 * for the same connection before: nothing here will present either again.
 */
export const claimConnection = async (
	db: MemoriamDatabase,
	client: Pick<ApiClient, 'withCredential'>
): Promise<AccountState> => {
	const pending = await pendingCredential(db);
	if (pending === undefined) return reconcileAccount(db, client);

	const result = await client.withCredential(pending.credential).connection();
	if (!result.ok) {
		return reconcileAccount(db, client);
	}

	const connection = result.value;
	const previous = await credentialFor(db, connection.id);
	await keepCredential(db, connection.id, pending);
	const replaced = await replaceBinding(db, connection.id);
	await bindLibrary(db, {
		connectionId: connection.id,
		provider: connection.provider,
		...(connection.accountId === null ? {} : { accountId: connection.accountId }),
		...(connection.displayName === null ? {} : { displayName: connection.displayName }),
	});
	if (previous !== undefined && previous.credential !== pending.credential) {
		await retire(client, previous.credential, connection.id);
	}
	if (replaced !== undefined) await retire(client, replaced.credential, replaced.id);
	return { kind: 'connected', connection };
};

const replaceBinding = async (
	db: MemoriamDatabase,
	connectionId: string
): Promise<CredentialRecord | undefined> => {
	const bound = await boundConnection(db);
	if (bound === undefined || bound.connectionId === connectionId) return undefined;
	const held = await credentialFor(db, bound.connectionId);
	await forgetCredential(db, bound.connectionId);
	await unbindLibrary(db, { connectionId: bound.connectionId });
	return held;
};

const retire = async (client: Client, credential: string, connectionId: string): Promise<void> => {
	const old = client.withCredential(credential);
	await old
		.connection()
		.then(async (seen) => {
			if (seen.ok && seen.value.id === connectionId)
				await old.revokeGrant(seen.value.grantId);
		})
		.catch(() => undefined);
};

export type DisconnectOutcome = { ok: true } | { ok: false; refusal: Refusal };

/**
 * Disconnect on the server, then here. Only in that order, and only once the
 * server has let go: letting go here first and failing to reach the server
 * would leave the account connected there — with a live refresh token — and
 * nothing on this device able to name it.
 *
 * On the server, this device is signed out and no other (`signOut`). The last
 * device out takes the account with it, and the app's access at the provider
 * is withdrawn then.
 *
 * Here, the library is let go of and every passage kept (`unbindLibrary`), by
 * name: the answer can arrive after the library was bound elsewhere, which is
 * then left as it is. Nothing on the remote is touched.
 */
export const disconnectAccount = async (
	db: MemoriamDatabase,
	client: Client,
	connectionId: string
): Promise<DisconnectOutcome> => {
	const held = await credentialFor(db, connectionId);
	if (held !== undefined) {
		const result = await client.withCredential(held.credential).signOut();
		const done =
			result.ok || result.refusal === 'not_found' || result.refusal === 'credential_revoked';
		if (!done) return result;
	}
	await forgetCredential(db, connectionId);
	await unbindLibrary(db, { connectionId });
	return { ok: true };
};

/**
 * Stop syncing on this device without the server's say: the way out when it
 * will not, or cannot, disconnect. Nothing is asked of the server and nothing
 * on it is touched, so the connection may well live on there. The credential
 * is kept, so a later connect of the same account can retire its grant.
 */
export const stopSyncingHere = async (
	db: MemoriamDatabase,
	connectionId: string
): Promise<void> => {
	await unbindLibrary(db, { connectionId });
};
