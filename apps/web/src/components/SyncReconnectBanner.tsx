import type { SyncScheduler } from '@skysa/client';
import { Link } from '@tanstack/react-router';
import { useLiveQuery } from 'dexie-react-hooks';

import { t } from '../i18n/t.js';
import { boundConnection } from '../store/connection.js';
import { useDb } from '../store/database.js';
import { PROVIDER_LABELS } from '../sync/account.js';
import { syncScheduler, useSyncStatus } from '../sync/runtime.js';
import { needsReconnect } from '../sync/status.js';

/**
 * Actionable banner shown on Today when syncing has stopped because the storage
 * account needs to be connected again (`needsReconnect`).
 */
export const SyncReconnectBanner = ({
	scheduler = syncScheduler,
}: Readonly<{ scheduler?: Pick<SyncScheduler, 'status' | 'subscribe'> }>) => {
	const db = useDb();
	const status = useSyncStatus(scheduler);
	const bound = useLiveQuery(() => boundConnection(db), [db]);

	if (!needsReconnect(status)) return null;

	const provider = bound?.provider === undefined ? undefined : PROVIDER_LABELS[bound.provider];
	return (
		<div className="conflicts-banner sync-reconnect-banner" role="alert">
			<p>
				{provider === undefined
					? t('sync.status.reconnectGeneric')
					: t('sync.status.reconnect', { provider })}
			</p>
			<Link to="/settings" className="button primary">
				{t('sync.settings.connectAgain')}
			</Link>
		</div>
	);
};
