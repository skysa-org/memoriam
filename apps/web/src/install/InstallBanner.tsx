import { isHidden } from '@skysa/storage';
import { useLiveQuery } from 'dexie-react-hooks';
import { useSyncExternalStore } from 'react';

import { Icon } from '../components/Icon.js';
import { useMediaQuery } from '../components/ui/layout.js';
import { t } from '../i18n/t.js';
import { useDb } from '../store/database.js';
import { dismissInstall, getInstallDismissed } from '../store/prefs.js';
import { isLive } from '../store/rowStates.js';
import { type Device, type ManualInstall, manualInstall, thisDevice } from './installHow.js';
import { type InstallPrompt, installPrompt } from './installPrompt.js';

// docs/ARCHITECTURE.md#install-paths
export interface InstallBannerProps {
	/** What the browser has said about installing. Injected for tests. */
	prompt?: InstallPrompt;
	/** Which browser this is, for one that has no install event. Injected for tests. */
	device?: Device;
	/** What the app is called. */
	name?: string;
}

const MANUAL: Readonly<Record<ManualInstall, (name: string) => string>> = {
	'home-screen': (name) => t('install.homeScreen', { app: name }),
	dock: (name) => t('install.dock', { app: name }),
};

export const InstallBanner = ({
	prompt = installPrompt,
	device = thisDevice(),
	name = import.meta.env.VITE_APP_NAME ?? t('install.thisApp'),
}: InstallBannerProps) => {
	const db = useDb();
	const wanted = useLiveQuery(
		async () =>
			!(await getInstallDismissed(db)) &&
			(await db.notes.filter((row) => isLive(row) && !isHidden(row.path)).count()) > 0,
		[db]
	);
	const inBrowser = useMediaQuery('(display-mode: browser)');
	const state = useSyncExternalStore(prompt.subscribe, prompt.state);

	if (wanted !== true || !inBrowser || state.kind === 'installed') return null;
	const manual = state.kind === 'ready' ? undefined : manualInstall(device);
	if (state.kind !== 'ready' && manual === undefined) return null;

	return (
		<aside className="banner install-banner" aria-label={t('install.label', { app: name })}>
			<span className="install-banner-text">
				{manual === undefined ? t('install.offer', { app: name }) : MANUAL[manual](name)}
			</span>
			{state.kind === 'ready' && (
				<button
					type="button"
					className="install-banner-install"
					onClick={() => {
						void state.install();
					}}
				>
					{t('install.install')}
				</button>
			)}
			<button
				type="button"
				className="icon icon-quiet"
				aria-label={t('common.dismiss')}
				title={t('install.dontShowAgain')}
				onClick={() => {
					void dismissInstall(db);
				}}
			>
				<Icon name="close" />
			</button>
		</aside>
	);
};
