import type { ApiClient, SyncScheduler } from '@skysa/client';
import { cell } from '@skysa/storage';

import type { MemoriamDatabase } from '../store/db.js';
import { claimConnection, reconcileAccount } from './account.js';

export type SyncKeepingDeps = Readonly<{
	db: MemoriamDatabase;
	client: Pick<ApiClient, 'withCredential'>;
	scheduler: Pick<SyncScheduler, 'status' | 'subscribe'>;
}>;

type Refusal = ReturnType<SyncScheduler['status']>['refusal'];

const reachesNothing = (refusal: Refusal): boolean =>
	refusal === 'credential_revoked' || refusal === 'credential_required';

/** Claims the connection once, and asks after the account each time the scheduler comes to say its credential reaches nothing. */
export const startSyncKeeping = ({ db, client, scheduler }: SyncKeepingDeps): (() => void) => {
	void claimConnection(db, client).catch(() => undefined);
	const reconcile = (refusal: Refusal): void => {
		if (reachesNothing(refusal)) void reconcileAccount(db, client).catch(() => undefined);
	};
	const seen = cell<Refusal>(scheduler.status().refusal);
	reconcile(seen.current);
	return scheduler.subscribe(() => {
		const { refusal } = scheduler.status();
		if (refusal === seen.current) return;
		seen.current = refusal;
		reconcile(refusal);
	});
};
