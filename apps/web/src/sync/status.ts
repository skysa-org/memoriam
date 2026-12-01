import type { SchedulerStatus } from '@skysa/client';

/**
 * Whether connecting the account again is what this status waits on:
 * `credential_required`, `credential_revoked` or `reauthorize_required`,
 * while the phase is `attention`. A message is not a reason.
 */
export const needsReconnect = (status: SchedulerStatus): boolean =>
	status.phase === 'attention' &&
	(status.refusal === 'credential_required' ||
		status.refusal === 'credential_revoked' ||
		status.refusal === 'reauthorize_required');
