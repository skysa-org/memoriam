import { api } from '@skysa/client';

import { startBadgeKeeping } from './store/badgeKeeping.js';
import { db } from './store/db.js';
import { browserStorage, startStorageKeeping } from './store/persistence.js';
import { startSyncKeeping, type SyncKeepingDeps } from './sync/keeping.js';
import { syncScheduler } from './sync/runtime.js';

export type BackgroundDeps = SyncKeepingDeps &
	Readonly<{
		storage: ReturnType<typeof browserStorage>;
		now: () => number;
	}>;

/** Starts the work that follows the data whether or not a screen is open, and returns what stops all of it. */
export const startBackground = (
	deps: BackgroundDeps = {
		db,
		client: api,
		scheduler: syncScheduler,
		storage: browserStorage(),
		now: () => Date.now(),
	}
): (() => void) => {
	const stops = [startSyncKeeping(deps), startStorageKeeping(deps), startBadgeKeeping(deps)];
	return () => {
		stops.forEach((stop) => {
			stop();
		});
	};
};
