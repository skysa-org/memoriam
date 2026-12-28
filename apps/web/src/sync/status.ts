import type { SchedulerStatus } from '@skysa/client';

/**
 * An attention status needs reconnection when it carries a credential refusal.
 * `authorization required` without a refusal, which @skysa/client 1.1.0
 * reported for a freshly issued token refused, is still taken as one.
 */
export const needsReconnect = (status: SchedulerStatus): boolean =>
	status.phase === 'attention' &&
	(status.refusal === 'credential_required' ||
		status.refusal === 'credential_revoked' ||
		status.refusal === 'reauthorize_required' ||
		(status.refusal === undefined && status.error === 'authorization required'));
