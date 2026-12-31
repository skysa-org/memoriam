import {
	answer,
	api as appApi,
	type ApiClient,
	type Asked,
	type InstanceConfig,
	isLongRun,
	type SchedulerStatus,
	type SyncScheduler,
	useInstanceConfig,
} from '@skysa/client';
import type { EntitlementCode, ProviderKind } from '@skysa/protocol';
import type { SyncProgress } from '@skysa/sync';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useRef, useState, useSyncExternalStore } from 'react';

import { formatMoment } from '../i18n/dates.js';
import { t } from '../i18n/t.js';
import { boundConnection } from '../store/connection.js';
import { useDb } from '../store/database.js';
import type { SyncStateRecord } from '../store/db.js';
import { pendingOpCount } from '../store/queue.js';
import {
	CONNECTABLE,
	disconnectAccount,
	PROVIDER_LABELS,
	startConnecting,
	stopSyncingHere,
} from '../sync/account.js';
import {
	type ConnectReturn,
	connectReturn as appConnectReturn,
	type Returned,
} from '../sync/connectReturn.js';
import { syncScheduler, useSyncStatus } from '../sync/runtime.js';
import { needsReconnect } from '../sync/status.js';
import { ConflictsBanner } from './ConflictsBanner.js';
import { Icon } from './Icon.js';
import { ProviderIcon } from './ProviderIcon.js';
import { CodeBeside, SyncGate } from './SyncGate.js';
import { ConfirmDialog } from './ui/ConfirmDialog.js';
import { RunProgress } from './ui/RunProgress.js';

// docs/ARCHITECTURE.md#sync-section
type Client = Pick<ApiClient, 'config' | 'startConnect' | 'withCredential' | 'checkConnectCode'>;

type Offer =
	| Readonly<{ kind: 'asking' }>
	| Readonly<{ kind: 'ready'; providers: readonly ProviderKind[] }>
	| Readonly<{ kind: 'unavailable' }>;

const REFUSED: Readonly<
	Record<'returned' | 'status', Readonly<Record<EntitlementCode | 'unspecified', () => string>>>
> = {
	returned: {
		not_allowed: () => t('sync.returned.refused.notAllowed'),
		lapsed: () => t('sync.returned.refused.lapsed'),
		limit_reached: () => t('sync.returned.refused.limitReached'),
		unspecified: () => t('sync.returned.refused.unspecified'),
	},
	status: {
		not_allowed: () => t('sync.status.refused.notAllowed'),
		lapsed: () => t('sync.status.refused.lapsed'),
		limit_reached: () => t('sync.status.refused.limitReached'),
		unspecified: () => t('sync.status.refused.unspecified'),
	},
};

const refusedWords = (kind: 'returned' | 'status', code: EntitlementCode | undefined): string =>
	REFUSED[kind][code ?? 'unspecified']();

const returnedWords = ({ outcome, code }: Returned, codeRefused: boolean): string => {
	switch (outcome) {
		case 'refused':
			return codeRefused ? t('sync.returned.refused.code') : refusedWords('returned', code);
		case 'ok':
			return t('sync.returned.ok');
		case 'denied':
			return t('sync.returned.denied');
		case 'failed':
			return t('sync.returned.failed');
		case 'partial':
			return t('sync.returned.partial');
		case 'expired':
			return t('sync.returned.expired');
	}
};

const offerOf = (asked: Asked<InstanceConfig>): Offer => {
	switch (asked.kind) {
		case 'asking':
			return { kind: 'asking' };
		case 'unreachable':
			return { kind: 'unavailable' };
		case 'answered':
			return {
				kind: 'ready',
				providers: CONNECTABLE.filter((kind) => asked.value.providers.includes(kind)),
			};
	}
};

const countLine = (progress: SyncProgress, provider: string): string => {
	switch (progress.stage) {
		case 'scanning':
			return progress.listing
				? t('sync.status.looking', { provider, count: progress.found })
				: t('sync.status.receiving', {
						provider,
						done: progress.done,
						total: progress.found,
					});
		case 'receiving':
			return progress.listing
				? t('sync.status.checkingFound', { provider, count: progress.total })
				: t('sync.status.receiving', {
						provider,
						done: progress.done,
						total: progress.total,
					});
		case 'uploading':
			return t('sync.status.sending', {
				provider,
				done: progress.done,
				total: progress.total,
			});
	}
};

const listingLine = (progress: SyncProgress | undefined, provider: string): string | undefined => {
	if (progress?.stage === 'receiving' && progress.listing) {
		return t('sync.status.checking', { provider });
	}
	if (progress?.stage === 'scanning' && progress.listing) {
		return t('sync.status.lookingStart', { provider });
	}
	return undefined;
};

const syncingLine = (progress: SyncProgress | undefined, provider: string): string => {
	const count = isLongRun(progress) ? countLine(progress, provider) : undefined;
	return count ?? listingLine(progress, provider) ?? t('sync.status.syncing');
};

const statusLine = (
	status: SchedulerStatus,
	provider: string,
	syncable: boolean,
	now: number
): string => {
	const error = status.error ?? t('sync.failed');
	switch (status.phase) {
		case 'local':
		case 'idle':
			return status.lastSyncAt === undefined
				? t('sync.status.idle')
				: t('sync.status.idleSince', { time: formatMoment(status.lastSyncAt, now) });
		case 'syncing':
			return status.waiting === true
				? t('sync.status.waiting')
				: syncingLine(status.progress, provider);
		case 'offline':
			return t('sync.status.offline');
		case 'paused':
			return t('sync.status.paused', { provider });
		case 'retrying':
			return t('sync.status.retrying', { error });
		case 'attention':
			if (needsReconnect(status)) return t('sync.status.reconnect', { provider });
			if (!syncable) return t('sync.unsupported');
			if (status.refusal === 'not_entitled')
				return refusedWords('status', status.denial?.code);
			return status.stuck === undefined
				? t('sync.status.attention', { error })
				: t('sync.status.stuck', {
						path: status.stuck.path,
						error: status.stuck.error ?? error,
					});
	}
};

type Standing =
	Readonly<{ kind: 'reconnect' }> | Readonly<{ kind: 'refused'; reason: string | undefined }>;

const standingOf = (status: SchedulerStatus, syncable: boolean): Standing | undefined => {
	if (needsReconnect(status)) return { kind: 'reconnect' };
	if (syncable && status.phase === 'attention' && status.refusal === 'not_entitled') {
		return { kind: 'refused', reason: status.denial?.reason };
	}
	return undefined;
};

const reasonOf = (standing: Standing): string | undefined =>
	standing.kind === 'refused' ? standing.reason : undefined;

type Kept = Readonly<{ connectionId: string; standing: Standing }>;

const keptAfter = (
	prev: Kept | undefined,
	connectionId: string,
	now: Standing | undefined,
	phase: SchedulerStatus['phase']
): Kept | undefined => {
	if (now !== undefined) {
		const mine = prev?.connectionId === connectionId ? prev.standing : undefined;
		if (mine !== undefined && mine.kind === now.kind && reasonOf(mine) === reasonOf(now))
			return prev;
		return { connectionId, standing: now };
	}
	if (phase === 'syncing') return prev;
	return undefined;
};

const useStanding = (
	scheduler: Pick<SyncScheduler, 'status' | 'subscribe'>,
	syncable: boolean,
	connectionId: string
): Standing | undefined => {
	const keptRef = useRef<Kept | undefined>(undefined);
	const subscribe = useCallback(
		(onStoreChange: () => void) => scheduler.subscribe(onStoreChange),
		[scheduler]
	);
	const getSnapshot = useCallback((): Standing | undefined => {
		const said = scheduler.status();
		const next = keptAfter(
			keptRef.current,
			connectionId,
			standingOf(said, syncable),
			said.phase
		);
		if (next !== keptRef.current) keptRef.current = next;
		return next?.connectionId === connectionId ? next.standing : undefined;
	}, [scheduler, connectionId, syncable]);
	return useSyncExternalStore(subscribe, getSnapshot);
};

const ConnectAgain = ({ connect, busy }: Readonly<{ connect: () => void; busy: boolean }>) => (
	<div className="form-actions">
		<button type="button" className="button primary" disabled={busy} onClick={connect}>
			{t('sync.settings.connectAgain')}
		</button>
	</div>
);

interface Props {
	client?: Client;
	scheduler?: Pick<SyncScheduler, 'status' | 'subscribe' | 'syncNow' | 'pause'>;
	connectReturn?: Pick<ConnectReturn, 'peek' | 'entering'>;
	leave?: (url: string) => void;
	now?: () => number;
}

type Held = 'refused' | 'unreachable';

const Refused = ({
	reason,
	config,
	client,
	connect,
	busy,
	enterCode,
}: Readonly<{
	reason: string | undefined;
	config: Asked<InstanceConfig>;
	client: Client;
	connect: () => void;
	busy: boolean;
	enterCode: boolean;
}>) => (
	<>
		{reason !== undefined && <p className="field-hint">{reason}</p>}
		{config.kind !== 'asking' && (
			<SyncGate gate={answer(config)?.connectGate} client={client} enterCode={enterCode}>
				<ConnectAgain connect={connect} busy={busy} />
			</SyncGate>
		)}
	</>
);

const Connected = ({
	bound,
	kind,
	client,
	config,
	scheduler,
	connect,
	busy,
	now,
	tell,
	enterCode,
}: Readonly<{
	bound: SyncStateRecord;
	kind: ProviderKind;
	client: Client;
	config: Asked<InstanceConfig>;
	scheduler: NonNullable<Props['scheduler']>;
	connect: (provider: ProviderKind) => void;
	busy: boolean;
	now: number;
	tell: (said: string) => void;
	enterCode: boolean;
}>) => {
	const db = useDb();
	const status = useSyncStatus(scheduler);
	const unsent = useLiveQuery(() => pendingOpCount(db), [db]) ?? 0;
	const syncable = CONNECTABLE.includes(kind);
	const standing = useStanding(scheduler, syncable, bound.connectionId);
	const reconnect = standing?.kind === 'reconnect';
	const [asking, setAsking] = useState(false);
	const [held, setHeld] = useState<Held | undefined>(undefined);
	const provider = PROVIDER_LABELS[kind];

	const disconnect = async () => {
		setAsking(false);
		const outcome = await disconnectAccount(db, client, bound.connectionId).catch(
			() => undefined
		);
		if (outcome === undefined) {
			setHeld('unreachable');
			return;
		}
		if (!outcome.ok) {
			setHeld('refused');
			return;
		}
		tell(t('sync.disconnect.done'));
	};

	return (
		<>
			<p className="sync-account">
				<ProviderIcon kind={kind} />
				<span>
					{bound.displayName === undefined
						? t('sync.settings.syncsWith', { provider })
						: t('sync.settings.syncsWithAccount', {
								provider,
								account: bound.displayName,
							})}
				</span>
			</p>
			<p
				className={needsReconnect(status) ? 'field-hint sync-problem' : 'field-hint'}
				role="status"
			>
				{statusLine(status, provider, syncable, now)}
			</p>
			{standing?.kind === 'refused' && (
				<Refused
					reason={standing.reason}
					config={config}
					client={client}
					connect={() => {
						connect(kind);
					}}
					busy={busy}
					enterCode={enterCode}
				/>
			)}
			{reconnect && (
				<CodeBeside
					asked={answer(config)?.connectGate?.connectCode}
					client={client}
					enterCode={enterCode}
				>
					<ConnectAgain
						connect={() => {
							connect(kind);
						}}
						busy={busy}
					/>
				</CodeBeside>
			)}
			{status.phase === 'syncing' && isLongRun(status.progress) && (
				<RunProgress status={status} label={t('sync.settings.progress')} />
			)}
			<div className="form-actions">
				<button
					type="button"
					className="button"
					disabled={status.phase === 'syncing'}
					onClick={() => {
						void scheduler.syncNow();
					}}
				>
					<Icon name="sync" />
					{status.phase === 'paused'
						? t('sync.settings.resume')
						: t('sync.settings.syncNow')}
				</button>
				{status.phase === 'syncing' && (
					<button
						type="button"
						className="button"
						title={t('sync.settings.pauseHint')}
						onClick={() => {
							scheduler.pause();
						}}
					>
						{t('sync.settings.pause')}
					</button>
				)}
				<button
					type="button"
					className="button"
					onClick={() => {
						setHeld(undefined);
						setAsking(true);
					}}
				>
					{t('sync.settings.disconnect')}
				</button>
			</div>
			{held !== undefined && (
				<div className="settings-said" role="alert">
					<p>
						{held === 'refused'
							? t('sync.disconnect.refused')
							: t('sync.disconnect.unreachable')}
					</p>
					{unsent > 0 && (
						<p>
							<strong className="sync-unsent">
								{t('sync.disconnect.unsent', { count: unsent, provider })}
							</strong>
						</p>
					)}
					<div className="form-actions">
						<button
							type="button"
							className="button"
							onClick={() => {
								void stopSyncingHere(db, bound.connectionId).then(() => {
									tell(t('sync.disconnect.done'));
								});
							}}
						>
							{t('sync.disconnect.here')}
						</button>
					</div>
				</div>
			)}
			{asking && (
				<ConfirmDialog
					title={t('sync.disconnect.title', { provider })}
					confirmLabel={t('sync.disconnect.confirm')}
					tone="danger"
					onConfirm={() => {
						void disconnect();
					}}
					onCancel={() => {
						setAsking(false);
					}}
				>
					{t('sync.disconnect.body', { provider })}
					{unsent > 0 && (
						<strong className="sync-unsent">
							{t('sync.disconnect.unsent', { count: unsent, provider })}
						</strong>
					)}
				</ConfirmDialog>
			)}
		</>
	);
};

const Offered = ({
	offer,
	connect,
	busy,
}: Readonly<{
	offer: Offer;
	connect: (provider: ProviderKind) => void;
	busy: ProviderKind | undefined;
}>) => {
	if (offer.kind === 'asking') {
		return (
			<p className="field-hint" role="status">
				{t('sync.settings.checking')}
			</p>
		);
	}
	if (offer.kind === 'unavailable') {
		return <p className="field-hint">{t('sync.settings.unavailable')}</p>;
	}
	if (offer.providers.length === 0)
		return <p className="field-hint">{t('sync.settings.none')}</p>;
	return (
		<div className="form-actions">
			{offer.providers.map((kind) => (
				<button
					key={kind}
					type="button"
					className="button"
					disabled={busy !== undefined}
					onClick={() => {
						connect(kind);
					}}
				>
					<ProviderIcon kind={kind} />
					{busy === kind
						? t('sync.settings.connecting', { provider: PROVIDER_LABELS[kind] })
						: t('sync.settings.connect', { provider: PROVIDER_LABELS[kind] })}
				</button>
			))}
		</div>
	);
};

export const SyncSettings = ({
	client = appApi,
	scheduler = syncScheduler,
	connectReturn = appConnectReturn,
	leave = (url) => {
		window.location.assign(url);
	},
	now = Date.now,
}: Readonly<Props>) => {
	const db = useDb();
	const bound = useLiveQuery(async () => (await boundConnection(db)) ?? null, [db]);
	const config = useInstanceConfig(client);
	const offer = offerOf(config);
	const gate = answer(config)?.connectGate;
	const [returned] = useState(() => connectReturn.peek());
	const [enterCode] = useState(() => connectReturn.entering());
	const codeRefused = returned?.aboutCode === true;
	const [busy, setBusy] = useState<ProviderKind | undefined>(undefined);
	const [said, setSaid] = useState<string | undefined>(undefined);

	const connect = (provider: ProviderKind) => {
		setBusy(provider);
		setSaid(undefined);
		void startConnecting(db, client, provider, window.location.pathname)
			.then((started) => {
				if (started.ok) {
					leave(started.value);
					return;
				}
				setBusy(undefined);
				setSaid(t('sync.settings.refused', { provider: PROVIDER_LABELS[provider] }));
			})
			.catch(() => {
				setBusy(undefined);
				setSaid(t('sync.settings.startFailed'));
			});
	};

	return (
		<section className="settings-section" aria-labelledby="settings-sync">
			<h2 id="settings-sync">{t('sync.settings.title')}</h2>
			{returned !== undefined && (
				<p className="settings-said" role="status">
					{returnedWords(returned, codeRefused)}
				</p>
			)}
			{bound === undefined ? null : bound === null || bound.provider === undefined ? (
				<>
					<p className="field-hint">{t('sync.settings.hint')}</p>
					<SyncGate gate={gate} client={client} enterCode={enterCode}>
						<Offered offer={offer} connect={connect} busy={busy} />
					</SyncGate>
				</>
			) : (
				<Connected
					bound={bound}
					kind={bound.provider}
					client={client}
					config={config}
					scheduler={scheduler}
					connect={connect}
					busy={busy !== undefined}
					now={now()}
					tell={setSaid}
					enterCode={enterCode}
				/>
			)}
			{said !== undefined && (
				<p className="settings-said" role="status">
					{said}
				</p>
			)}
			<ConflictsBanner />
		</section>
	);
};
