import type { SchedulerStatus } from '@skysa/client';

/**
 * An attention status needs reconnection when it carries a credential refusal.
 * When a freshly issued token is refused, the pinned @skysa/client 1.1.0
 * scheduler reports `authorization required` without a refusal.
 */
export const needsReconnect = (status: SchedulerStatus): boolean =>
	status.phase === 'attention' &&
	(status.refusal === 'credential_required' ||
		status.refusal === 'credential_revoked' ||
		status.refusal === 'reauthorize_required' ||
		(status.refusal === undefined && status.error === 'authorization required'));
